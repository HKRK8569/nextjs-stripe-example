import { app } from "@/server";

export type { AppType } from "@/server";

function handle(request: Request) {
  return app.fetch(request);
}

export { handle as GET, handle as POST, handle as PATCH, handle as DELETE };
