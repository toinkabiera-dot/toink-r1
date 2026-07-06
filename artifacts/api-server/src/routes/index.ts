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

export default router;
