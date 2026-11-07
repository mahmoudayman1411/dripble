export function withNoStore<Arguments extends unknown[]>(
  handler: (...args: Arguments) => Response | Promise<Response>,
): (...args: Arguments) => Promise<Response> {
  return async (...args) => {
    let response: Response;
    try {
      response = await handler(...args);
    } catch {
      response = Response.json({ success: false, error: "Request could not be completed." }, { status: 500 });
    }
    response.headers.set("Cache-Control", "no-store");
    return response;
  };
}
