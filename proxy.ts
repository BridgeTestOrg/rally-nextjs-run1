import { NextResponse, type NextRequest } from "next/server";

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname !== "/") {
    const destination = request.nextUrl.clone();
    destination.pathname = "/";
    destination.hash = "waitlist";
    return NextResponse.redirect(destination, 303);
  }

  const contentType = request.headers.get("content-type")?.toLowerCase();
  if (
    request.method === "POST" &&
    contentType?.startsWith("multipart/form-data;") &&
    !request.headers.has("next-action")
  ) {
    // Native waitlist submissions need a fresh document with their action state.
    const destination = request.nextUrl.clone();
    destination.pathname = "/waitlist-submit/native";
    return NextResponse.rewrite(destination);
  }

  return NextResponse.next();
}

export const config = { matcher: ["/", "/waitlist-submit/:path*"] };
