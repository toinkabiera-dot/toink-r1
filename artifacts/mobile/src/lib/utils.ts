//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
