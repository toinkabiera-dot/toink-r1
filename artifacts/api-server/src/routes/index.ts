//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { Router, type IRouter } from "express";
import healthRouter from "./health";
import authRouter from "./auth";
import stationsRouter from "./stations";
import staffRouter from "./staff";
import customersRouter from "./customers";
import transactionsRouter from "./transactions";
import earnApprovalsRouter from "./earn-approvals";
import adminRouter from "./admin";
import smsRedeemRouter from "./sms-redeem";
import qrLandingRouter from "./qr-landing";
import newFeaturesRouter from "./new-features";
import fuelLevelsRouter from "./fuel-levels";
import notificationsRouter from "./notifications";
import bloggerRouter from "./blogger";
import accountsRouter from "./accounts";
import postsRouter from "./posts";

const router: IRouter = Router();

router.use(healthRouter);
router.use(authRouter);
router.use(stationsRouter);
router.use(staffRouter);
router.use(customersRouter);
router.use(transactionsRouter);
router.use(earnApprovalsRouter);
router.use(adminRouter);
router.use(smsRedeemRouter);
router.use("/qr", qrLandingRouter);
router.use(newFeaturesRouter);
router.use(fuelLevelsRouter);
router.use(notificationsRouter);
  router.use(bloggerRouter);
router.use(accountsRouter);
router.use(postsRouter);

export default router;
