import { connection } from "next/server";
import Page from "@/app/page";

export const instant = false;

// Give build validation a path distinct from the native postback. That path
// needs a full render because a PPR resume omits native action state from HTML.
export function generateStaticParams() {
  return [{ postback: "sample" }];
}

export default async function WaitlistPostback({ searchParams }: PageProps<"/waitlist-submit/[postback]">) {
  await connection();
  return <Page searchParams={searchParams} params={Promise.resolve({})} />;
}
