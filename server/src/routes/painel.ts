import { Router } from "express";
import { resolveTenant } from "../middleware/tenant.js";

export const painelRouter = Router();

painelRouter.get("/me", resolveTenant, (req, res) => {
  res.json({ clinicaId: req.clinicaId });
});
