import express from "express";
import cors from "cors";
import path from "path";
import fs from "fs/promises";
import { fileURLToPath } from "url";
import { randomUUID } from "node:crypto";
import { createProxyMiddleware } from "http-proxy-middleware";
import { generateToken, verifyToken, hashPassword, comparePassword } from "./auth.mjs";
import https from "https";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = process.env.DATA_DIR ?? path.join(process.cwd(), "data");
const STORAGE_FILE = path.join(DATA_DIR, "api-keys.json");
const USERS_FILE = path.join(DATA_DIR, "users.json");
const DIST_DIR = process.env.DIST_DIR ?? path.join(process.cwd(), "dist");
const PORT = Number(process.env.PORT ?? 4000);
const HOST = process.env.HOST ?? "0.0.0.0";

const app = express();

// Прокси для iiko API - ВАЖНО: должен быть первым middleware
app.use('/iiko', createProxyMiddleware({
  target: 'https://api-ru.iiko.services',
  changeOrigin: true,
  secure: true,
  pathRewrite: {
    '^/iiko': ''
  },
  onProxyReq: (proxyReq, req, res) => {
    console.log(`[iiko proxy] ${req.method} ${req.path} -> https://api-ru.iiko.services${req.path.replace(/^\/iiko/, '')}`);
  },
  onError: (err, req, res) => {
    console.error('[iiko proxy] Error:', err.message);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Proxy error', message: err.message });
    }
  },
  onProxyRes: (proxyRes, req, res) => {
    console.log(`[iiko proxy] Response: ${proxyRes.statusCode} for ${req.method} ${req.path}`);
  }
}));

app.use(cors());
app.use(express.json({ limit: "1mb" }));

// Middleware для проверки авторизации
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers["authorization"];
  const token = authHeader && authHeader.split(" ")[1];

  if (!token) {
    return res.status(401).json({ message: "Требуется авторизация" });
  }

  const decoded = verifyToken(token);
  if (!decoded) {
    return res.status(403).json({ message: "Недействительный токен" });
  }

  req.userId = decoded.userId;
  next();
};

const ensureStorage = async () => {
  await fs.mkdir(DATA_DIR, { recursive: true });
  
  // Создаем файл для API ключей
  try {
    await fs.access(STORAGE_FILE);
  } catch {
    await fs.writeFile(STORAGE_FILE, JSON.stringify({ keys: [] }, null, 2), "utf-8");
  }
  
  // Создаем файл для пользователей и добавляем админа если его нет
  try {
    await fs.access(USERS_FILE);
    const users = await readUsers();
    if (users.length === 0) {
      const adminPassword = await hashPassword("admin123");
      const adminUser = {
        id: randomUUID(),
        name: "admin",
        password: adminPassword,
        role: "admin",
        createdAt: new Date().toISOString(),
      };
      users.push(adminUser);
      await writeUsers(users);
      console.log("✅ Создан администратор: admin / admin123");
    }
  } catch (error) {
    await fs.writeFile(USERS_FILE, JSON.stringify({ users: [] }, null, 2), "utf-8");
    // Если файл не существовал, создаем админа после создания файла
    const adminPassword = await hashPassword("admin123");
    const adminUser = {
      id: randomUUID(),
      name: "admin",
      password: adminPassword,
      role: "admin",
      createdAt: new Date().toISOString(),
    };
    const users = [adminUser];
    await writeUsers(users);
    console.log("✅ Создан администратор: admin / admin123");
  }
};

const readKeys = async () => {
  const raw = await fs.readFile(STORAGE_FILE, "utf-8");
  const parsed = JSON.parse(raw);
  return Array.isArray(parsed.keys) ? parsed.keys : [];
};

const writeKeys = async (keys) => {
  await fs.writeFile(STORAGE_FILE, JSON.stringify({ keys }, null, 2), "utf-8");
};

const readUsers = async () => {
  const raw = await fs.readFile(USERS_FILE, "utf-8");
  const parsed = JSON.parse(raw);
  return Array.isArray(parsed.users) ? parsed.users : [];
};

const writeUsers = async (users) => {
  await fs.writeFile(USERS_FILE, JSON.stringify({ users }, null, 2), "utf-8");
};

const readUserKeys = async (userId) => {
  const keys = await readKeys();
  return keys.filter(key => key.userId === userId);
};

const writeUserKeys = async (userId, userKeys) => {
  const allKeys = await readKeys();
  const otherKeys = allKeys.filter(key => key.userId !== userId);
  const newKeys = [...otherKeys, ...userKeys];
  await writeKeys(newKeys);
};

const sanitizeKey = (record) => ({
  id: record.id,
  name: record.name,
  apiLogin: record.apiLogin,
  favorite: Boolean(record.favorite),
  createdAt: record.createdAt,
  updatedAt: record.updatedAt,
  lastUsedAt: record.lastUsedAt ?? null,
});

// Middleware для проверки прав администратора
const requireAdmin = async (req, res, next) => {
  try {
    const users = await readUsers();
    const currentUser = users.find(u => u.id === req.userId);
    
    if (!currentUser || currentUser.role !== "admin") {
      return res.status(403).json({ message: "Требуются права администратора" });
    }
    
    next();
  } catch (error) {
    console.error("Admin check failed:", error);
    res.status(500).json({ message: "Ошибка проверки прав" });
  }
};

// Создание пользователя (только для админа)
app.post("/api/admin/users", authenticateToken, requireAdmin, async (req, res) => {
  const { name, password } = req.body ?? {};
  
  if (!name || !password || password.length < 6) {
    return res.status(400).json({ message: "Имя и пароль (минимум 6 символов) обязательны" });
  }

  try {
    const users = await readUsers();
    const existingUser = users.find(user => user.name === name);
    
    if (existingUser) {
      return res.status(409).json({ message: "Пользователь с таким именем уже существует" });
    }

    const hashedPassword = await hashPassword(password);
    const newUser = {
      id: randomUUID(),
      name,
      password: hashedPassword,
      role: "user",
      createdAt: new Date().toISOString(),
    };

    users.push(newUser);
    await writeUsers(users);
    
    res.status(201).json({
      id: newUser.id,
      name: newUser.name,
      role: newUser.role
    });
  } catch (error) {
    console.error("Failed to create user:", error);
    res.status(500).json({ message: "Не удалось создать пользователя" });
  }
});

// Получение списка пользователей (только для админа)
app.get("/api/admin/users", authenticateToken, requireAdmin, async (req, res) => {
  try {
    const users = await readUsers();
    const usersWithoutPasswords = users.map(({ password, ...user }) => user);
    res.json(usersWithoutPasswords);
  } catch (error) {
    console.error("Failed to get users:", error);
    res.status(500).json({ message: "Не удалось получить список пользователей" });
  }
});

// Удаление пользователя (только для админа)
app.delete("/api/admin/users/:id", authenticateToken, requireAdmin, async (req, res) => {
  const { id } = req.params;
  
  if (id === req.userId) {
    return res.status(400).json({ message: "Нельзя удалить самого себя" });
  }

  try {
    const users = await readUsers();
    const filtered = users.filter((user) => user.id !== id);
    if (filtered.length === users.length) {
      return res.status(404).json({ message: "Пользователь не найден" });
    }
    
    await writeUsers(filtered);
    
    // Также удаляем все API ключи удаленного пользователя
    const keys = await readKeys();
    const filteredKeys = keys.filter((key) => key.userId !== id);
    await writeKeys(filteredKeys);
    
    res.status(204).end();
  } catch (error) {
    console.error("Failed to delete user:", error);
    res.status(500).json({ message: "Не удалось удалить пользователя" });
  }
});

// Авторизация пользователя
app.post("/api/auth/login", async (req, res) => {
  const { name, password } = req.body ?? {};
  
  if (!name || !password) {
    return res.status(400).json({ message: "Имя и пароль обязательны" });
  }

  try {
    const users = await readUsers();
    const user = users.find(u => u.name === name);
    
    if (!user || !(await comparePassword(password, user.password))) {
      return res.status(401).json({ message: "Неверное имя или пароль" });
    }

    const token = generateToken(user.id);
    res.json({
      user: {
        id: user.id,
        name: user.name,
        role: user.role || "user"
      },
      token
    });
  } catch (error) {
    console.error("Failed to login user:", error);
    res.status(500).json({ message: "Не удалось войти в систему" });
  }
});

// Получение информации о текущем пользователе
app.get("/api/auth/me", authenticateToken, async (req, res) => {
  try {
    const users = await readUsers();
    const user = users.find(u => u.id === req.userId);
    
    if (!user) {
      return res.status(404).json({ message: "Пользователь не найден" });
    }

    res.json({
      id: user.id,
      name: user.name,
      role: user.role || "user"
    });
  } catch (error) {
    console.error("Failed to get user info:", error);
    res.status(500).json({ message: "Не удалось получить информацию о пользователе" });
  }
});

app.get("/api/keys", authenticateToken, async (req, res) => {
  try {
    const keys = await readUserKeys(req.userId);
    res.json(keys.map(sanitizeKey));
  } catch (error) {
    console.error("Failed to read keys:", error);
    res.status(500).json({ message: "Не удалось загрузить ключи" });
  }
});

app.post("/api/keys", authenticateToken, async (req, res) => {
  const { name, apiLogin, favorite } = req.body ?? {};
  const normalizedName = typeof name === "string" ? name.trim() : "";
  const normalizedLogin = typeof apiLogin === "string" ? apiLogin.trim() : "";

  if (normalizedName.length < 2 || normalizedLogin.length < 4) {
    return res.status(400).json({ message: "Укажите корректное имя и API ключ" });
  }

  try {
    const userKeys = await readUserKeys(req.userId);
    const existing = userKeys.find(
      (key) => key.apiLogin === normalizedLogin && key.name.toLowerCase() === normalizedName.toLowerCase(),
    );
    if (existing) {
      return res.status(409).json({ message: "Такой ключ уже существует" });
    }

    const now = new Date().toISOString();
    const record = {
      id: randomUUID(),
      userId: req.userId,
      name: normalizedName,
      apiLogin: normalizedLogin,
      favorite: Boolean(favorite),
      createdAt: now,
      updatedAt: now,
      lastUsedAt: null,
    };

    const updatedUserKeys = [...userKeys, record];
    await writeUserKeys(req.userId, updatedUserKeys);
    res.status(201).json(sanitizeKey(record));
  } catch (error) {
    console.error("Failed to save key:", error);
    res.status(500).json({ message: "Не удалось сохранить ключ" });
  }
});

app.patch("/api/keys/:id", authenticateToken, async (req, res) => {
  const { id } = req.params;
  const { name, apiLogin, favorite, lastUsedAt } = req.body ?? {};

  try {
    const userKeys = await readUserKeys(req.userId);
    const index = userKeys.findIndex((key) => key.id === id);
    if (index === -1) {
      return res.status(404).json({ message: "Ключ не найден" });
    }

    const next = { ...userKeys[index] };
    if (typeof name === "string" && name.trim().length >= 2) {
      next.name = name.trim();
    }
    if (typeof apiLogin === "string" && apiLogin.trim().length >= 4) {
      next.apiLogin = apiLogin.trim();
    }
    if (typeof favorite === "boolean") {
      next.favorite = favorite;
    }
    if (typeof lastUsedAt === "string") {
      next.lastUsedAt = lastUsedAt;
    }

    next.updatedAt = new Date().toISOString();
    userKeys[index] = next;
    await writeUserKeys(req.userId, userKeys);
    res.json(sanitizeKey(next));
  } catch (error) {
    console.error("Failed to update key:", error);
    res.status(500).json({ message: "Не удалось обновить ключ" });
  }
});

app.delete("/api/keys/:id", authenticateToken, async (req, res) => {
  const { id } = req.params;
  try {
    const userKeys = await readUserKeys(req.userId);
    const filtered = userKeys.filter((key) => key.id !== id);
    if (filtered.length === userKeys.length) {
      return res.status(404).json({ message: "Ключ не найден" });
    }
    await writeUserKeys(req.userId, filtered);
    res.status(204).end();
  } catch (error) {
    console.error("Failed to delete key:", error);
    res.status(500).json({ message: "Не удалось удалить ключ" });
  }
});

await ensureStorage();

// Загрузка SSL сертификатов
let sslOptions = null;
try {
  const certPath = path.join(process.cwd(), 'certs', 'fullchain.pem');
  const keyPath = path.join(process.cwd(), 'certs', 'privkey.pem');
  
  await fs.access(certPath);
  await fs.access(keyPath);
  
  sslOptions = {
    key: await fs.readFile(keyPath),
    cert: await fs.readFile(certPath)
  };
  
  console.log('✅ SSL сертификаты загружены');
} catch (error) {
  console.warn('⚠️  SSL сертификаты не найдены, используем HTTP');
}

try {
  await fs.access(DIST_DIR);
  app.use(express.static(DIST_DIR));
  app.get("*", async (req, res, next) => {
    if (req.path.startsWith("/api/")) {
      return next();
    }
    try {
      res.sendFile(path.join(DIST_DIR, "index.html"));
    } catch (error) {
      next(error);
    }
  });
} catch {
  console.warn("Static build not found, API server will run without serving client bundle.");
}

if (sslOptions) {
  // Запуск HTTPS сервера
  https.createServer(sslOptions, app).listen(443, HOST, () => {
    console.log(`🔒 HTTPS Server listening on https://${HOST}:443`);
  });
  
  // Также запускаем HTTP для редиректа на HTTPS
  app.listen(80, HOST, () => {
    console.log(`🌐 HTTP Server listening on http://${HOST}:80 (redirects to HTTPS)`);
  });
} else {
  // Запуск только HTTP сервера
  app.listen(PORT, HOST, () => {
    console.log(`🌐 HTTP Server listening on http://${HOST}:${PORT}`);
  });
}
