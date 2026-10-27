/**
 * Click-to-chat link (no WhatsApp API): staff open it and press send. `phone` is the canonical
 * 01XXXXXXXXX form, which WhatsApp wants as 8801XXXXXXXXX.
 */
export function whatsappLink(phone: string, text: string): string {
  return `https://wa.me/88${phone}?text=${encodeURIComponent(text)}`;
}
