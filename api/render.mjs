import { handleOptionsRequest, handleRenderRequest } from "./_lib/http.mjs";

export const GET = (request) => handleRenderRequest(request);
export const POST = (request) => handleRenderRequest(request);
export const OPTIONS = () => handleOptionsRequest();
