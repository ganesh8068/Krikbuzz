import { Router } from "express";
import { logout, authenticate } from "../controllers/auth.controller.js";
export const auth = Router();
auth.post("/logout", logout);
auth.post(["/signup", "/login"], authenticate);
