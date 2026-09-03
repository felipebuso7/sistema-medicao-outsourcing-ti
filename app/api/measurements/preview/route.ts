import { NextRequest, NextResponse } from "next/server";
import { previewMeasurement } from "@/lib/measurement";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    return NextResponse.json(await previewMeasurement(body.competence, body.orgUnitId));
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Falha ao gerar prévia." },
      { status: 422 }
    );
  }
}
