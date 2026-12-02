import { handleDocsRequest, handleOptionsRequest } from "./_lib/http.mjs";

export const GET = (request) => handleDocsRequest(request);
export const OPTIONS = () => handleOptionsRequest();
