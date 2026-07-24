import { Router, type IRouter } from "express";
import healthRouter from "./health";
import authRouter from "./auth";
import stationsRouter from "./stations";
import staffRouter from "./staff";
import customersRouter from "./customers";
import transactionsRouter from "./transactions";
import adminRouter from "./admin";
import smsRedeemRouter from "./sms-redeem";
import qrLandingRouter from "./qr-landing";
import newFeaturesRouter from "./new-features";
import fuelLevelsRouter from "./fuel-levels";
import notificationsRouter from "./notifications";
import bloggerRouter from "./blogger";

const router: IRouter = Router();

router.use(healthRouter);
router.use(authRouter);
router.use(stationsRouter);
router.use(staffRouter);
router.use(customersRouter);
router.use(transactionsRouter);
router.use(adminRouter);
router.use(smsRedeemRouter);
router.use("/qr", qrLandingRouter);
router.use(newFeaturesRouter);
router.use(fuelLevelsRouter);
router.use(notificationsRouter);
  router.use(bloggerRouter);

export default router;
