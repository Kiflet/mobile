/** Where the backend answers (KIFLET_URL): by default `make clients-up`'s. */
export const url = process.env.KIFLET_URL ?? "http://localhost:8080";

/** A text from a phone, as the SMS provider brings it to the backend. */
export async function text(from: string, message: string): Promise<string> {
  const answer = await fetch(new URL("/api/callbacks/sms/inbound", url), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Webhook-Secret": process.env.SMS_INBOUND_SECRET ?? "clients-sms-webhook-secret",
    },
    body: JSON.stringify({ from, message }),
  });
  if (!answer.ok) throw new Error(`The text "${message}": ${answer.status}`);
  return ((await answer.json()) as { outcome: string }).outcome;
}

/**
 * Someone at a desk, using the dashboard's own forms: the API's `app`
 * operations take their place once the backend has them.
 */
export class Office {
  private readonly cookies = new Map<string, string>();

  static async signedIn(identifier = "demo@kiflet.et", password = "kiflet-demo") {
    const office = new Office();
    await office.post("/login", { identifier, password });
    return office;
  }

  async get(path: string): Promise<string> {
    const answer = await this.ask(path, {});
    if (!answer.ok) throw new Error(`GET ${path}: ${answer.status}`);
    return answer.text();
  }

  /** Posts a form, and returns where the dashboard goes next. */
  async post(path: string, form: Record<string, string>): Promise<string> {
    const answer = await this.ask(path, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Origin: url },
      body: new URLSearchParams(form).toString(),
    });
    const next = answer.headers.get("Location");
    const flash = this.cookies.get("kiflet_flash") ?? "";
    if (answer.status !== 303 || !next || flash.includes("error")) {
      const said = (await answer.text()).match(/field-error">([^<]*)/)?.[1];
      throw new Error(`POST ${path}: ${answer.status} ${said ?? flash}`);
    }
    return next;
  }

  private async ask(path: string, init: RequestInit): Promise<Response> {
    const answer = await this.askOnce(path, init);
    if (answer.status !== 429) return answer;
    // 600 requests a minute; two runs close together make more.
    const seconds = Number(answer.headers.get("Retry-After") ?? 60);
    await new Promise((resolve) => setTimeout(resolve, (seconds + 1) * 1000));
    return this.askOnce(path, init);
  }

  private async askOnce(path: string, init: RequestInit): Promise<Response> {
    const cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
    const answer = await fetch(new URL(path, url), {
      ...init,
      headers: { ...init.headers, Cookie: cookie },
      redirect: "manual",
    });
    for (const set of answer.headers.getSetCookie()) {
      const [, name, value] = /^([^=]+)=([^;]*)/.exec(set) ?? [];
      if (name) this.cookies.set(name, value ?? "");
    }
    return answer;
  }

  /** Lets a driver carry 50 loads at once, the most there can be. */
  allowManyLoads = () =>
    this.post("/app/settings", {
      name: "Abay Freight PLC",
      contact_phone: "0911000002",
      contact_email: "demo@kiflet.et",
      region_city: "Addis Ababa",
      customer_language: "en",
      max_active_per_driver: "50",
    });

  /** Books a load for a driver. */
  async book(driverId: string): Promise<string> {
    const next = await this.post("/app/shipments", {
      origin_city: "Addis Ababa",
      origin_address: "Kality depot",
      destination_city: "Hawassa",
      destination_address: "Lakeside store",
      customer_name: "Abyssinia Traders",
      customer_phone: "0911223344",
      cargo_description: "Cement",
      cargo_weight: "10000",
      priority: "normal",
      driver_id: driverId,
    });
    return next.split("/").pop()!;
  }

  cancel = (load: string) =>
    this.post(`/app/shipments/${load}/cancel`, { reason: "customer_request", note: "" });
  assign = (load: string, driver_id: string) =>
    this.post(`/app/shipments/${load}/assign`, { driver_id });
  unassign = (load: string) => this.post(`/app/shipments/${load}/unassign`, {});
  write = (load: string, note: string) =>
    this.post(`/app/shipments/${load}/note`, { note, to: "driver" });
}
