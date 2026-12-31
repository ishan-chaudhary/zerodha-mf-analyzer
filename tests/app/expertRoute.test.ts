import { POST as ask } from "@/app/api/expert/ask/route";
import { POST as review } from "@/app/api/expert/review/route";

test.each(["cross-site", "same-site", null])("the expert's routes refuse requests from other websites: %s", async (site) => {
  const request = () => new Request("http://localhost:3000/api/expert", { method: "POST", body: "{}", headers: site ? { "sec-fetch-site": site } : {} });
  expect((await review(request())).status).toBe(403);
  expect((await ask(request())).status).toBe(403);
});
