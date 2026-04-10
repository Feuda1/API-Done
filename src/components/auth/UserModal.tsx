import { useState, useEffect } from "react";
import { X } from "lucide-react";
import { UserManagement } from "./UserManagement";

interface UserModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const UserModal = ({ isOpen, onClose }: UserModalProps) => {
  const [isModalOpenState, setIsModalOpenState] = useState(isOpen);

  useEffect(() => {
    setIsModalOpenState(isOpen);
  }, [isOpen]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Overlay */}
      <div 
        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
        onClick={onClose}
      />
      
      {/* Modal */}
      <div className="relative bg-surface border border-border/60 rounded-2xl shadow-2xl max-w-4xl w-full mx-4 max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-border/40">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-accent/10 text-accent">
              <div className="h-5 w-5 rounded-full bg-accent text-white text-xs flex items-center justify-center font-bold">
                U
              </div>
            </div>
            <div>
              <h2 className="text-xl font-semibold">Управление пользователями</h2>
              <p className="text-sm text-text-muted">Создавайте и управляйте учетными записями</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-full p-2 text-text-muted hover:text-text hover:bg-surface-muted transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        
        {/* Content */}
        <div className="p-6">
          <UserManagement />
        </div>
      </div>
    </div>
  );
};