import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { z } from "zod";

const schema = z.object({
  competence: z.string().regex(/^\d{4}-\d{2}$/),
  orgUnitId: z.string().min(1),
  description: z.string().min(3),
  nature: z.enum(["DEBIT", "CREDIT", "REPLACEMENT"]),
  totalCents: z.number().int().positive(),
  serial: z.string().optional()
});

export async function POST(request: NextRequest) {
  try {
    const input = schema.parse(await request.json());
    const unit = await db.orgUnit.findUnique({ where: { id: input.orgUnitId } });
    if (!unit) return NextResponse.json({ error: "Obra/unidade não encontrada." }, { status: 404 });
    return NextResponse.json(
      await db.extraCharge.create({
        data: {
          ...input,
          companyId: unit.companyId,
          unitCents: input.totalCents,
          quantity: 1
        }
      })
    );
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Cobrança inválida." },
      { status: 422 }
    );
  }
}
