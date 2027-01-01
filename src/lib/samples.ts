export const sampleClientMessages = [
  {
    id: "salon-website",
    sampleReply:"Simple request form is fine for now, keep our desk diary so skip live calendar. Yes to haircut/colour prices and the Maps link. Actually skip the Gallery page for now, we don't have photos ready. No worries, I'll send the logo. ₹35,000 approved, launch by 14 March with 2 revision rounds. Payment vaddu.",
    evidence: [["Online booking", "customers should book online"], ["Mobile layout", "Should look good on phone"], ["Gallery page", "Gallery"]],
    title: "Salon Website (Booking Fork + Hinglish Exclusion)",
    channel: "WhatsApp",
    message: `Hey! Need a modern 5-page salon site for Juniper & Comb ✨ Home, Services, About, Gallery, Contact I think? Should look good on phone. Can you put the haircut/colour prices up and add the Maps link?

Main thing is customers should book online. Right now whoever's at the desk puts bookings in a diary. Can we keep that for now or does it need a calendar thing? Online payment abhi nahi chahiye, they'll pay here.

How soon can we get it up? ASAP if poss, next Friday maybe? The logo is on the sign but no idea who has the file. There are photos on Insta. I'll ask around and see who has the originals.`,
  },
  {
    id: "boutique-online-shop",
    sampleReply:"Hi! Catalogue and WhatsApp enquiries for our first 24 sarees please, no checkout. GST is included. I'll send photos and manage stock myself. Let's launch by 12 April. Skip the Instagram feed.",
    evidence: [["Online shop", "add an online shop for sarees"], ["Product details", "fabric, colour, care notes and price"]],
    title: "Boutique Online Shop (E-Commerce Fork + Hedge Words)",
    channel: "Email",
    message: `Subject: A shop for the Thread & Tamarind site

Hi,

Could you add an online shop for sarees to our current site? I want shoppers to see the fabric, colour, care notes and price on each product page. People currently message us on WhatsApp to ask what's in stock, which works OK until we do a pop-up.

I'll send the spreadsheet when my sister's finished it. A few sarees are one-offs. If we sell one at a pop-up, can I mark it sold from my phone? I've asked our accountant if the prices should include GST. We use two couriers, so I don't have a single shipping rate to give you yet.

Maybe Instagram feed later, if that's easy. Let me know what you need from me to put a quote together.

Thanks,
Mira`,
  },
  {
    id: "clinic-redesign",
    sampleReply:"Checked with Dr Rao. Launch by 4 Jan, please ignore the 15 Jan date. Link the existing hosted portal for reports, no custom dashboard. Appointment requests can use our form. Reception will supply the photos.",
    evidence: [["Appointment button", "book appointment button"], ["Patient portal", "simple patient portal"]],
    title: "Clinic Redesign (Contradictory Deadlines + PII)",
    channel: "WhatsApp",
    message: `Hi, can you redo the Cedar Lane Clinic site? Reception keeps getting calls asking which entrance to use. Can we put hours, directions and a book appointment button right at the top on mobile? I'll check which doctors are still on the old page.

Contact details for the draft:
+1 (202) 555-0147
reception@cedarlane.example
UPI is cedarlane-demo@upi. Let me check with reception before you put it up.

We need launch by 15 Jan.

Actually before 5 Jan for inauguration. Just saw the banner, sorry!

Also can we have a simple patient portal? Dr Rao said something about patients getting reports there. I'll ask her what she meant.`,
  },
] as const;

export function sampleClaims(message: string) {
  const sample = sampleClientMessages.find(item => item.message === message);
  return (sample?.evidence ?? []).map(([title, exactQuote]) => ({
    id: crypto.randomUUID(), title, exactQuote, category: "Confirmed" as const,
    detail: exactQuote, implementationOpen: false, impactedTaskIds: [],
    source: "human" as const, approvalState: "pending" as const, meaningConfirmedByHuman: false,
    quoteStatus: "not_applicable" as const, quoteOffsets: null, trustFlags: [], implementationForks: [],
  }));
}
