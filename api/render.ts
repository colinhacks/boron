import { handleOptionsRequest, handleRenderRequest } from "../src/server/http.ts";

export const GET = (request: Request) => handleRenderRequest(request);
export const POST = (request: Request) => handleRenderRequest(request);
export const OPTIONS = () => handleOptionsRequest();
