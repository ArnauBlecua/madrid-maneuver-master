import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";

import { VIOLATIONS, type ViolationType } from "../sim/rules-config";
import { PLAN_LIMITS, type PlanRequest } from "./plan";
import { createPracticePlan } from "@/server/ai/practice-plan.server";

const severity = z.enum(["leve", "deficiente", "eliminatoria"]);
const count = z.number().int().min(0).max(999);

const requestSchema = z.object({
  exams: z
    .array(
      z.object({
        date: z.string().max(40),
        apto: z.boolean(),
        durationSec: z.number().min(0).max(36000),
        transmission: z.enum(["manual", "automatic"]).nullable(),
        leve: count,
        deficiente: count,
        eliminatoria: count,
        faults: z
          .array(
            z.object({
              type: z.string().refine((t): t is ViolationType => t in VIOLATIONS, "Falta desconocida"),
              title: z.string().max(120),
              severity,
              count: z.number().int().min(1).max(999),
            }),
          )
          .max(PLAN_LIMITS.MAX_FAULT_KINDS),
      }),
    )
    .min(1)
    .max(PLAN_LIMITS.MAX_EXAMS),
  notes: z.string().max(PLAN_LIMITS.MAX_NOTES),
});

/** Sends the student's exam results to Lovable AI and returns a personalised practice plan. */
export const generatePracticePlan = createServerFn({ method: "POST" })
  .inputValidator((input: PlanRequest) => requestSchema.parse(input) as PlanRequest)
  .handler(async ({ data }) => {
    let request: Request | undefined;
    try {
      request = getRequest();
    } catch {
      request = undefined;
    }
    return createPracticePlan(data, request);
  });
