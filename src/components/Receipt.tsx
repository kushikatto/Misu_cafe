import type { CartLine } from "../lib/types";
import { money, dateTimeFa } from "../lib/format";

type Props = {
  customerName: string; orderCode: string; createdAt?: string;
  lines: CartLine[]; total: number; discount?: number;
};
export default function Receipt({ customerName, orderCode, createdAt = new Date().toISOString(), lines, total, discount = 0 }: Props) {
  return <section className="receipt">
    <div className="receipt-logo"><img src={`${import.meta.env.BASE_URL}images/misu-logo.png`} alt="لوگوی کافه رستوران میسو"/></div>
    <div className="receipt-meta"><span>نام مشتری: {customerName || "—"}</span><span>کد سفارش: {orderCode}</span></div>
    <div className="receipt-date">{dateTimeFa(createdAt)}</div>
    <div className="receipt-rule"/>
    <div className="receipt-head"><span>شرح کالا</span><span>تعداد</span><span>قیمت کل</span></div>
    {lines.map((line, i) => <div className="receipt-line" key={`${line.product.id}-${i}`}>
      <div className="receipt-item-name">{line.product.name}{line.extras.length > 0 && <small>افزودنی: {line.extras.map(x => x.name).join("، ")}</small>}</div>
      <span>{money(line.quantity)}</span>
      <span>{money(line.quantity * line.product.price + line.extras.reduce((s, x) => s + x.price, 0))}</span>
    </div>)}
    {discount > 0 && <div className="receipt-line"><span>تخفیف</span><span>—</span><span>{money(discount)}</span></div>}
    <div className="receipt-dash"/>
    <div className="receipt-total"><strong>جمع کل:</strong><strong>{money(total)} تومان</strong></div>
    <div className="receipt-thanks">از انتخاب شما متشکریم</div>
    <div className="receipt-flourish">❧</div>
    <footer>تهران، کارگر شمالی، بین صادقی و دکتر فاطمی، بازارچه لاله<br/>021-86052055<br/>@misu_cafe_rastaurant</footer>
  </section>;
}
