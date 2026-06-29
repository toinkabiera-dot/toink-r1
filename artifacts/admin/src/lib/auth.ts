import { useEffect, useState } from "react";
import { useLocation } from "wouter";

const ADMIN_TOKEN_KEY = "admin_token";

export function getAdminToken() {
  return localStorage.getItem(ADMIN_TOKEN_KEY);
}

export function setAdminToken(token: string) {
  localStorage.setItem(ADMIN_TOKEN_KEY, token);
}

export function removeAdminToken() {
  localStorage.removeItem(ADMIN_TOKEN_KEY);
}

export function useAuth() {
  const [token, setTokenState] = useState<string | null>(getAdminToken());
  const [, setLocation] = useLocation();

  useEffect(() => {
    const handleStorageChange = () => {
      setTokenState(getAdminToken());
    };
    window.addEventListener("storage", handleStorageChange);
    return () => window.removeEventListener("storage", handleStorageChange);
  }, []);

  const logout = () => {
    removeAdminToken();
    setTokenState(null);
    setLocation("/login");
  };

  return {
    isAuthenticated: !!token,
    token,
    logout,
  };
}
