import { NextResponse, type NextRequest } from "next/server";

/**
 * Suscribe la cuenta de WhatsApp Business (WABA) a esta app de Meta para que
 * Meta envíe los mensajes entrantes al webhook. Uso administrativo puntual.
 * Protegido con el mismo WHATSAPP_VERIFY_TOKEN (cabecera x-admin-token).
 */
export const dynamic = "force-dynamic";

const GRAPH = process.env.WHATSAPP_GRAPH_VERSION ?? "v23.0";

export async function POST(request: NextRequest) {
  const expected = process.env.WHATSAPP_VERIFY_TOKEN;
  if (!expected || request.headers.get("x-admin-token") !== expected) {
    return new NextResponse("Forbidden", { status: 403 });
  }
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const waba = request.nextUrl.searchParams.get("waba");
  if (!token || !waba || !/^\d+$/.test(waba)) {
    return NextResponse.json({ error: "missing token or waba" }, { status: 400 });
  }
  const url = `https://graph.facebook.com/${GRAPH}/${waba}/subscribed_apps`;
  const post = await fetch(url, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
  const postBody = await post.json().catch(() => ({}));
  const get = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  const getBody = await get.json().catch(() => ({}));
  return NextResponse.json({ subscribe: { status: post.status, body: postBody }, current: getBody });
}
