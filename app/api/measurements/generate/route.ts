import { NextRequest, NextResponse } from "next/server";
import { generateMeasurement } from "@/lib/measurement";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    return NextResponse.json(await generateMeasurement(body.competence, body.orgUnitId));
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Falha ao gerar medição." },
      { status: 422 }
    );
  }
}
