export const money = (n: number) => new Intl.NumberFormat("fa-IR").format(Math.round(n || 0));
export const dateTimeFa = (value: string) => new Intl.DateTimeFormat("fa-IR", {
  dateStyle: "short", timeStyle: "short", timeZone: "Asia/Tehran"
}).format(new Date(value));
export const jalaliDate = (value = new Date()) => new Intl.DateTimeFormat("fa-IR", {
  year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Tehran"
}).format(value).replaceAll("/", "-");
