import { handleDocsRequest, handleOptionsRequest } from "../src/server/http.ts";

export const GET = (request: Request) => handleDocsRequest(request);
export const OPTIONS = () => handleOptionsRequest();
