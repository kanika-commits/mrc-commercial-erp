export class NextResponse extends Response {
  static json(value, init = {}) {
    return new NextResponse(JSON.stringify(value), {
      ...init,
      headers: { "content-type": "application/json", ...(init.headers || {}) },
    });
  }
}
