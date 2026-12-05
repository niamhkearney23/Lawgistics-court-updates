import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { latestSignoff, getSetting } from './repo.js';
import { signoffState } from './workflow.js';

/**
 * Scam first aid: one page, in English and Bahasa Malaysia, for a person who has just lost money to a scam.
 *
 * Everything a reader sees on the page is in PAGES below, and nowhere else. So is the line that points to the page
 * from stories about scams, and so is the page's own about-and-privacy page (`site`), which says who publishes it
 * and what it records. Each language has a text version: a fingerprint of its words, its share picture and,
 * for Bahasa Malaysia, the English it was checked against (see versionOf). A named lawyer signs off one exact
 * version in the workspace. Change a word here and the version changes, so the page comes down until that text
 * is signed off again.
 *
 * The page gives general information and official first steps only. It takes no personal details, and it
 * carries nothing that promotes Lawgistics, its platform or any lawyer.
 *
 * `seoTitle` and `description` are what a search engine shows for the page, and `intro` is the sentence an answer
 * engine is most likely to quote, so each names the number to call. A section marked `step` is one of the steps,
 * in order: search engines are handed those in full, in labelled form (see pageData in views/scamhelp.js).
 */
export const PAGE = 'scam-help';
export const LANGS = ['en', 'ms'];
export const HTML_LANG = { en: 'en-MY', ms: 'ms-MY' };
export const LANG_NAME = { en: 'English', ms: 'Bahasa Malaysia' };

/** Sources, cited by key. Found by search on 5 December 2026; see REVIEW_NOTES.all. `lang` marks a title that is not in English. */
const SOURCES = {
  bnm: { title: 'Bank Negara Malaysia: What can I do if I have been scammed?', url: 'https://www.bnm.gov.my/faqs/scams' },
  gov: { title: 'Government of Malaysia: NSRC 997 hotline', url: 'https://www.malaysia.gov.my/en/categories/safety-and-community/cybersecurity/nsrc-997-hotline' },
  govMs: { title: 'Kerajaan Malaysia: Hotline NSRC 997', url: 'https://www.malaysia.gov.my/my/categories/keselamatan--komuniti/keselamatan-siber/hotline-nsrc-997', lang: 'ms' },
  nfcc: { title: 'National Anti-Financial Crime Centre: National Scam Response Centre (NSRC)', url: 'https://nfcc.jpm.gov.my/index.php/en/about-nsrc' },
  nfccMs: { title: 'Pusat Pencegahan Jenayah Kewangan Nasional: NSRC', url: 'https://nfcc.jpm.gov.my/index.php/ms/nsrc', lang: 'ms' },
  hlb: { title: 'Hong Leong Bank: questions and answers on the National Scam Response Centre (PDF)', url: 'https://www.hlb.com.my/content/dam/hlb/my/docs/pdf/Help-and-Support/scam-fraud/hlb-nsrc-faq-en.pdf' },
  star997: { title: 'The Star, 26 July 2025: Calls to 997 scam hotline to be treated as police reports, says Deputy Comms Minister', url: 'https://www.thestar.com.my/news/nation/2025/07/26/calls-to-997-scam-hotline-to-be-treated-as-police-reports-says-deputy-comms-minister' },
  starFahmi: { title: "The Star, 4 March 2026: Call 997 if you've been scammed, says Fahmi", url: 'https://www.thestar.com.my/news/nation/2026/03/04/call-997-if-you-are-scammed-says-fahmi' },
  abm: { title: 'Association of Banks in Malaysia, 14 May 2024: Banks call for heightened vigilance against scams impersonating National Scam Response Centre officers', url: 'https://www.abm.org.my/press-releases/banks-call-for-heightened-vigilance-against-scams-impersonating-national-scam-response-centre-officers/' },
  sinar: { title: 'Sinar Harian: Jangan jawab panggilan dari Pusat Respon Scam Kebangsaan - PDRM', url: 'https://www.sinarharian.com.my/article/635457/berita/semasa/jangan-jawab-panggilan-dari-pusat-respon-scam-kebangsaan---pdrm', lang: 'ms' },
  starNsrc: { title: 'The Star, 9 May 2024: NSRC officers will not call the public, says Bukit Aman', url: 'https://www.thestar.com.my/news/nation/2024/05/09/nsrc-officers-will-not-call-the-public-says-bukit-aman' },
  mmDouble: { title: 'Malay Mail, 13 April 2026: Pay more, lose more: police warn of double scam trapping victims with fake recovery offers', url: 'https://www.malaymail.com/news/malaysia/2026/04/13/pay-more-lose-more-police-warn-of-double-scam-trapping-victims-with-fake-recovery-offers/216147' },
  starFirms: { title: 'The Star, 15 December 2025: Impostor law firms are scamming victims seeking help', url: 'https://www.thestar.com.my/news/nation/2025/12/15/impostor-law-firms-are-scamming-victims-seeking-help' },
  starRecovery: { title: "The Star, 18 October 2024: Scam loss 'recovery service' is just another con, says Bukit Aman", url: 'https://thestar.com.my/news/nation/2024/10/18/scam-loss-039recovery-service039-is-just-another-con-says-bukit-aman' },
  bar: { title: 'Malaysian Bar: Legal Directory', url: 'https://legaldirectory.malaysianbar.org.my/' },
  bnmAr: { title: 'Bank Negara Malaysia, Annual Report 2025: Fraud Resolution: Building Trust through Shared Accountability', url: 'https://www.bnm.gov.my/publications/ar2025/box4' },
  bnmComplaints: { title: 'Bank Negara Malaysia: Complaints or appeals', url: 'https://www.bnm.gov.my/complaints' },
  semak: { title: 'Royal Malaysia Police: Semak Mule', url: 'https://semakmule.rmp.gov.my/' },
  rtm: { title: "Berita RTM: Mangsa 'scam' jangan malu lapor segera kepada pihak berkuasa", url: 'https://berita.rtm.gov.my/nasional/senarai-berita-nasional/senarai-artikel/mangsa-scam-jangan-malu-lapor-segera-kepada-pihak-berkuasa/', lang: 'ms' },
};
const cite = (...keys) => keys.map((k) => ({ ...SOURCES[k] }));

/** Telephone numbers, written once so both languages always carry the same ones. */
const TEL = {
  nsrc: { tel: '997', text: '997' },
  befrienders: { tel: '+60376272929', text: '03-7627 2929' },
  heal: { tel: '15555', text: '15555' },
};

const EN = {
  path: '/scam-help',
  shortPath: '/scam',
  title: 'Scammed? Do this now.',
  seoTitle: 'Scammed in Malaysia? Call 997. What to do in the first hour',
  description:
    'Just lost money to a scam in Malaysia? Call 997, then your bank. The first steps in plain language: what to say, what to keep, where to get free help, and how to avoid being scammed a second time.',
  label: 'Scam first aid',
  intro: 'If a scammer has your money, call 997 now. The sooner the banks know, the better the chance of stopping it.',
  call: {
    verb: 'Call',
    number: TEL.nsrc,
    who: 'National Scam Response Centre (NSRC)',
    otherPhone: 'If you installed an app the scammer sent, or let them control your phone, call from another phone if you can.',
    fallback: 'Cannot get through? Call your bank’s fraud line. The number is on the back of your card and in your banking app.',
  },
  pledge: 'This page is free. It does not ask for money, your name, your IC number or your bank details, and there is nothing to fill in. Nobody will contact you because you opened it.',
  // The line shown with stories about scams elsewhere on the site. It gives an instruction, so it is part of the signed-off text.
  teaser: { lead: 'Just been scammed?', line: 'Call 997, then your bank. The first steps, on one page.' },
  switchTo: { lang: 'ms', label: 'Bahasa Malaysia' },
  sections: [
    {
      id: 'call',
      label: 'Step 1',
      step: true,
      heading: 'Call 997',
      body: `997 is the National Scam Response Centre (NSRC). It links the police, Bank Negara Malaysia and the banks, so that your report can reach the bank that received your money while the money may still be there.

Call 997 as soon as you realise you have been scammed. The official guidance is to call within 24 hours. If more time has passed, still report it to your bank and to the police.

Have these ready if you can. Do not wait to find everything before you call.

- Your bank and your account number
- The date, time and amount of each payment
- The account number, bank or e-wallet the money went to
- The scammer’s phone number, username or link
- What happened, in order, in a few sentences

You call 997. If someone phones you and says they are from the NSRC, hang up and call 997 yourself. The officer will not ask for your password, PIN or one-time code (TAC or OTP). Do not give those to anyone.`,
      note: '997 is for a scam that has just happened, and for reporting a caller who says they are from the NSRC. It is not for checking on an earlier report.',
      sources: cite('bnm', 'gov', 'nfcc', 'hlb', 'sinar', 'starNsrc'),
    },
    {
      id: 'bank',
      label: 'Step 2',
      step: true,
      heading: 'Call your bank',
      body: 'Call the bank or e-wallet your money left from. Use the number on the back of your card or inside the banking app. Do not use a number from a message, an advert or a search result.',
      say: {
        heading: 'What to say',
        lines: [
          { quote: 'I have been scammed and I want to report a fraud.' },
          { quote: 'Please stop or recall this payment.', then: 'Give the date, time, amount and the account it went to.' },
          { quote: 'Please block my card and my online banking.', then: 'Ask for this if you gave anyone your password, PIN or a one-time code, or installed an app they sent you.' },
          { quote: 'Please give me a reference number for this report.' },
        ],
      },
      after: `Write down the reference number, the time you called and the name of the person you spoke to.

Many banking apps have a “kill switch” that freezes your own account at once. If you cannot reach the bank quickly, use it.`,
      sources: cite('bnm', 'hlb', 'abm'),
    },
    {
      id: 'police',
      label: 'Step 3',
      step: true,
      heading: 'Make a police report',
      body: `Ask the 997 officer whether your call has been recorded as a police report. If the answer is no, or you are not sure, go to the nearest police station as soon as you can. Do not leave it longer than 24 hours.

Take your IC or passport, your payment records and your screenshots. Keep the report number and a copy of the report. Your bank and other bodies will ask for them.`,
      sources: cite('nfcc', 'bnm', 'hlb', 'star997', 'starFahmi'),
    },
    {
      id: 'evidence',
      label: 'Step 4',
      step: true,
      heading: 'Keep the evidence',
      body: `Stop replying to the scammer, but do not delete the chat, the messages or the call log. Save the chat before you block them.

- Screenshots of chats, profiles, adverts and websites, showing phone numbers, usernames, links and dates
- Payment receipts and bank statements
- The names and account numbers you paid
- Call logs, text messages and emails
- The name of any app or file they asked you to install
- Reference numbers from 997, your bank and the police

Write down what happened, in order, today, while you remember it. Keep copies somewhere other than your phone.

Do not send more money. Do not share a password, PIN or one-time code with anyone, whoever they say they are.`,
      sources: cite('hlb', 'gov'),
    },
    {
      id: 'second',
      label: 'Watch out',
      heading: 'Anyone who offers to get your money back',
      body: `After one scam, expect a second. Police have warned that people posing as lawyers, law firms, “recovery agents”, bank officers, police or NSRC staff contact victims, or advertise on Facebook and TikTok, and promise to recover the money for a fee.

- Police say no person or agency can guarantee to get scam money back. Do not pay anyone who promises that they can.
- Police have said the NSRC does not phone people. If a caller says they are from the NSRC, hang up and call 997 yourself.
- If a caller tells you to move your money to another account to keep it safe, hang up.
- Before you pay anyone who says they are a lawyer, look them up yourself in the Malaysian Bar’s [Legal Directory](https://legaldirectory.malaysianbar.org.my/), which lists lawyers in Peninsular Malaysia. Do not use a link they send you. Then call the firm on the number listed there, not the number they gave you, and check that the person who contacted you really works there.

Getting the money back is not certain. Acting fast gives you the best chance.`,
      sources: cite('mmDouble', 'starFirms', 'starRecovery', 'abm', 'sinar', 'starNsrc', 'bar', 'bnmAr'),
    },
    {
      id: 'help',
      label: 'Free help',
      heading: 'Where to get free help',
      places: [
        { name: 'National Scam Response Centre (NSRC)', what: 'For a scam that has just happened.', phone: TEL.nsrc },
        { name: 'Your bank', what: 'To report the fraud, block your account and make a formal complaint. Use the number on your card.' },
        { name: 'Financial Markets Ombudsman Service', what: 'If you disagree with your bank’s final answer, this service can review the dispute. It is free. You must complain to your bank first, and there are time limits and claim limits.' },
        { name: 'Bank Negara Malaysia (BNMLINK)', what: 'For complaints about how a bank or e-wallet has treated you.', link: { url: 'https://www.bnm.gov.my/complaints', text: 'bnm.gov.my/complaints' } },
        { name: 'Legal Aid Department (Jabatan Bantuan Guaman)', what: 'Government legal aid for people who cannot afford a lawyer. It will ask what you earn and own before it agrees to help. Ask whether it can help with your case.' },
        { name: 'Bar Council Legal Aid Centres', what: 'Run by the Malaysian Bar in Peninsular Malaysia for people who cannot afford a lawyer. Ask whether it can help with your case.' },
        { name: 'Semak Mule', what: 'A police website for checking a bank account or phone number before you pay anyone. A clean result does not prove an account is safe.', link: { url: 'https://semakmule.rmp.gov.my/', text: 'semakmule.rmp.gov.my' } },
      ],
      sources: cite('bnm', 'bnmAr', 'bnmComplaints', 'semak'),
    },
    {
      id: 'you',
      label: 'For you',
      heading: 'If this has shaken you',
      body: `Scammers are organised and practised. There is no shame in being caught by one, and no reason to hide it. Tell someone you trust what has happened.

If you feel you cannot cope, or you are thinking of harming yourself, talk to someone now.`,
      places: [
        { name: 'Befrienders Kuala Lumpur', what: 'Emotional support by phone.', phone: TEL.befrienders },
        { name: 'Talian HEAL', what: 'The Ministry of Health’s mental health line.', phone: TEL.heal },
      ],
      sources: cite('rtm'),
    },
  ],
  about: {
    label: 'About this page',
    heading: 'What this page is, and who checked it',
    what: 'This page gives general information about the official first steps after a scam in Malaysia. It is not legal advice, and it cannot tell you what will happen in your own case.',
    change: 'Phone numbers and procedures change. If anything here differs from what 997, your bank or the police tell you when you have called or visited them yourself, follow them. Do not follow instructions from anyone who phoned you.',
    counting: 'We count how many times this page is opened, how many times the Call 997 button is tapped, and the answers to the question below. We do not record who you are. [What we record, in full](/scam-help/about#privacy).',
    publisher: 'Published by Lawgistics Malaysia. [Who is behind this page](/scam-help/about#who).',
    report: 'Seen something wrong or out of date? Write to',
  },
  // The page's own about-and-privacy page. It is part of the signed-off text, and it is public only while the page is.
  site: {
    path: '/scam-help/about',
    title: 'About the scam first aid page, and your privacy',
    description: 'Who publishes the scam first aid page, how it is checked, and what it records: counts only, no personal details and no cookies.',
    back: 'Back to the first steps',
    sections: [
      {
        id: 'who',
        heading: 'Who publishes it',
        body: `The scam first aid page is published by Lawgistics Malaysia. Lawgistics explains Malaysian court decisions in plain language for the public.

Lawgistics is also a business. It provides services to lawyers and refers legal matters to lawyers in its network, and it is built with a law firm in Kuala Lumpur.

The page does not refer you to any lawyer, and it does not advertise a lawyer or a law firm. Nobody named on it has paid to be listed.`,
      },
      {
        id: 'checked',
        heading: 'How it is checked',
        body: `A lawyer reads every line of the scam first aid page against its sources before it is published, and the page names that lawyer. The same lawyer reads this page. If a line of either is changed, both are taken down until a lawyer has checked the new text.

We aim to check the whole page again at least every 90 days. The date of the last check is shown on the page.

The page gives general information. It is not legal advice, and the lawyer named on it is not acting for you.`,
      },
      {
        id: 'privacy',
        heading: 'What we record',
        body: `We ask for no personal details. There is nothing to fill in and nothing to sign up for.

We count:

- how many times the page is opened
- how many times the Call 997 button is tapped
- how many readers answer yes, and how many answer no, to “Did this page help?”

With each count we record the day and time. If you came here from a link on another website, we also record the name of that website, for example a search engine. If the link came from an organisation we work with, we record that organisation’s name. We do not record the address of the page you were on.

These records do not show who you are.

These pages set no cookies. If your browser sends a “Do Not Track” or “Global Privacy Control” signal, your visit is not counted.

Our server sees your internet address (IP address), as every website’s server does. We use it only to limit automated traffic. It stays in the server’s memory for at most 15 minutes after you last use the page, and is never written to our records. The company that hosts the page may keep technical logs of its own.

When you tap a telephone number, your own phone makes the call. We are not part of the call and we do not learn your number. A link to another website takes you to that website, which has its own privacy rules.`,
      },
    ],
    // Shown only when the publisher has given a contact email. The line that invites a report is `about.report`.
    contact: {
      id: 'contact',
      heading: 'Tell us if something is wrong',
      reply: 'If you write to us, we use your email address only to reply to you.',
      limits: 'We cannot advise on your own case. The organisations listed under “Where to get free help” can tell you what they can do.',
    },
  },
  ui: {
    skip: 'Skip to content',
    checkedBy: 'Checked by',
    lastChecked: 'Last checked',
    languageCheckedBy: 'Bahasa Malaysia checked by',
    draft: 'Draft. A lawyer has not checked this text yet.',
    terms: { what: 'What this is', checked: 'Checked', counting: 'What we count', publisher: 'Publisher' },
    sources: 'Sources',
    feedback: { question: 'Did this page help?', yes: 'Yes', no: 'No', thanks: 'Thank you. That is all we record: one yes or one no.' },
    // Shown at an address that does not exist, when the page has a web address of its own (SCAM_HELP_URL).
    notFound: 'There is no page at this address.',
  },
};

const MS = {
  path: '/bantuan-scam',
  shortPath: '/kena-scam',
  title: 'Kena scam? Buat ini sekarang.',
  seoTitle: 'Kena scam di Malaysia? Hubungi 997. Apa yang perlu dibuat dalam jam pertama',
  description:
    'Baru kehilangan wang akibat scam di Malaysia? Hubungi 997, kemudian bank anda. Langkah pertama dalam bahasa yang mudah: apa yang perlu dikatakan, apa yang perlu disimpan, di mana ada bantuan percuma, dan cara mengelak ditipu kali kedua.',
  label: 'Bantuan awal scam',
  intro: 'Jika wang anda sudah jatuh ke tangan scammer, hubungi 997 sekarang. Lebih cepat pihak bank tahu, lebih besar peluang untuk menyekat wang itu.',
  call: {
    verb: 'Hubungi',
    number: TEL.nsrc,
    who: 'Pusat Respons Scam Kebangsaan (NSRC)',
    otherPhone: 'Jika anda memasang aplikasi yang dihantar oleh scammer, atau membenarkan mereka mengawal telefon anda, buat panggilan daripada telefon lain jika boleh.',
    fallback: 'Tidak dapat menghubungi 997? Hubungi talian aduan penipuan bank anda. Nombornya ada di belakang kad dan di dalam aplikasi bank anda.',
  },
  pledge: 'Halaman ini percuma. Halaman ini tidak meminta wang, nama, nombor kad pengenalan atau butiran bank anda, dan tiada apa-apa yang perlu diisi. Tiada sesiapa akan menghubungi anda kerana anda membuka halaman ini.',
  teaser: { lead: 'Baru kena scam?', line: 'Hubungi 997, kemudian bank anda. Langkah pertama, dalam satu halaman.' },
  switchTo: { lang: 'en', label: 'English' },
  sections: [
    {
      id: 'call',
      label: 'Langkah 1',
      step: true,
      heading: 'Hubungi 997',
      body: `997 ialah talian Pusat Respons Scam Kebangsaan (NSRC). Pusat ini menghubungkan polis, Bank Negara Malaysia dan bank-bank, supaya laporan anda sampai kepada bank yang menerima wang anda semasa wang itu mungkin masih ada di sana.

Hubungi 997 sebaik sahaja anda sedar anda telah ditipu. Panduan rasmi ialah menghubungi dalam masa 24 jam. Jika sudah lebih lama, tetap laporkan kepada bank anda dan kepada polis.

Sediakan maklumat ini jika boleh. Jangan tunggu sehingga semuanya lengkap sebelum menelefon.

- Nama bank dan nombor akaun anda
- Tarikh, masa dan jumlah setiap bayaran
- Nombor akaun, bank atau e-dompet yang menerima wang itu
- Nombor telefon, nama pengguna atau pautan scammer
- Apa yang berlaku, mengikut urutan, dalam beberapa ayat

Anda yang menghubungi 997. Jika ada orang menelefon anda dan mengaku daripada NSRC, letak telefon dan hubungi 997 sendiri. Pegawai tidak akan meminta kata laluan, nombor PIN atau kod sekali guna (TAC atau OTP) anda. Jangan berikannya kepada sesiapa pun.`,
      note: '997 adalah untuk scam yang baru berlaku, dan untuk melaporkan pemanggil yang mengaku daripada NSRC. Talian ini bukan untuk menyemak status laporan terdahulu.',
      sources: cite('bnm', 'govMs', 'nfccMs', 'hlb', 'sinar', 'starNsrc'),
    },
    {
      id: 'bank',
      label: 'Langkah 2',
      step: true,
      heading: 'Hubungi bank anda',
      body: 'Hubungi bank atau e-dompet tempat wang anda keluar. Gunakan nombor di belakang kad atau di dalam aplikasi bank. Jangan gunakan nombor daripada mesej, iklan atau hasil carian.',
      say: {
        heading: 'Apa yang perlu dikatakan',
        lines: [
          { quote: 'Saya telah ditipu dan saya mahu melaporkan penipuan.' },
          { quote: 'Tolong hentikan atau tarik balik bayaran ini.', then: 'Berikan tarikh, masa, jumlah dan akaun penerima.' },
          { quote: 'Tolong sekat kad dan perbankan dalam talian saya.', then: 'Minta ini jika anda telah memberikan kata laluan, PIN atau kod sekali guna kepada sesiapa, atau memasang aplikasi yang mereka hantar.' },
          { quote: 'Tolong berikan nombor rujukan untuk laporan ini.' },
        ],
      },
      after: `Catat nombor rujukan, masa anda menelefon dan nama pegawai yang bercakap dengan anda.

Banyak aplikasi bank mempunyai “kill switch” yang membekukan akaun anda sendiri serta-merta. Jika anda tidak dapat menghubungi bank dengan cepat, gunakannya.`,
      sources: cite('bnm', 'hlb', 'abm'),
    },
    {
      id: 'police',
      label: 'Langkah 3',
      step: true,
      heading: 'Buat laporan polis',
      body: `Tanya pegawai 997 sama ada panggilan anda telah direkodkan sebagai laporan polis. Jika jawapannya tidak, atau anda tidak pasti, pergi ke balai polis terdekat secepat mungkin. Jangan tangguh lebih daripada 24 jam.

Bawa kad pengenalan atau pasport, rekod bayaran dan tangkap layar anda. Simpan nombor laporan dan salinan laporan itu. Bank anda dan agensi lain akan memintanya.`,
      sources: cite('nfccMs', 'bnm', 'hlb', 'star997', 'starFahmi'),
    },
    {
      id: 'evidence',
      label: 'Langkah 4',
      step: true,
      heading: 'Simpan bukti',
      body: `Berhenti membalas mesej scammer, tetapi jangan padam perbualan, mesej atau log panggilan. Simpan perbualan itu sebelum anda menyekat mereka.

- Tangkap layar (screenshot) perbualan, profil, iklan dan laman web, yang menunjukkan nombor telefon, nama pengguna, pautan dan tarikh
- Resit bayaran dan penyata bank
- Nama dan nombor akaun yang anda bayar
- Log panggilan, SMS dan e-mel
- Nama mana-mana aplikasi atau fail yang mereka minta anda pasang
- Nombor rujukan daripada 997, bank anda dan polis

Tulis apa yang berlaku, mengikut urutan, hari ini juga, selagi anda masih ingat. Simpan salinan di tempat lain selain telefon anda.

Jangan hantar wang lagi. Jangan kongsi kata laluan, PIN atau kod sekali guna dengan sesiapa, tidak kira mereka mengaku sebagai siapa.`,
      sources: cite('hlb', 'govMs'),
    },
    {
      id: 'second',
      label: 'Awas',
      heading: 'Sesiapa yang menawarkan untuk mendapatkan semula wang anda',
      body: `Selepas satu scam, jangkakan yang kedua. Polis telah memberi amaran bahawa ada pihak yang menyamar sebagai peguam, firma guaman, “ejen pemulihan wang”, pegawai bank, polis atau kakitangan NSRC. Mereka menghubungi mangsa, atau mengiklankan khidmat di Facebook dan TikTok, dan berjanji mendapatkan semula wang itu dengan bayaran.

- Polis menyatakan tiada individu atau agensi yang boleh menjamin wang scam dapat dikembalikan. Jangan bayar sesiapa yang berjanji boleh melakukannya.
- Polis menyatakan NSRC tidak menelefon orang ramai. Jika pemanggil mengaku daripada NSRC, letak telefon dan hubungi 997 sendiri.
- Jika pemanggil menyuruh anda memindahkan wang ke akaun lain supaya selamat, letak telefon.
- Sebelum membayar sesiapa yang mengaku peguam, semak sendiri nama mereka dalam [Direktori Guaman](https://legaldirectory.malaysianbar.org.my/) Badan Peguam Malaysia, yang menyenaraikan peguam di Semenanjung Malaysia. Jangan gunakan pautan yang mereka hantar. Kemudian hubungi firma itu melalui nombor yang tertera di situ, bukan nombor yang mereka berikan, dan pastikan orang yang menghubungi anda benar-benar bekerja di firma itu.

Tiada jaminan wang itu akan dapat dikembalikan. Bertindak pantas memberi peluang yang terbaik.`,
      sources: cite('mmDouble', 'starFirms', 'starRecovery', 'abm', 'sinar', 'starNsrc', 'bar', 'bnmAr'),
    },
    {
      id: 'help',
      label: 'Bantuan percuma',
      heading: 'Di mana ada bantuan percuma',
      places: [
        { name: 'Pusat Respons Scam Kebangsaan (NSRC)', what: 'Untuk scam yang baru berlaku.', phone: TEL.nsrc },
        { name: 'Bank anda', what: 'Untuk melaporkan penipuan, menyekat akaun dan membuat aduan rasmi. Gunakan nombor pada kad anda.' },
        { name: 'Perkhidmatan Ombudsman Pasaran Kewangan (FMOS)', what: 'Jika anda tidak bersetuju dengan keputusan muktamad bank, perkhidmatan ini boleh menyemak pertikaian itu. Ia percuma. Anda perlu membuat aduan kepada bank dahulu, dan ada had masa serta had tuntutan.' },
        { name: 'Bank Negara Malaysia (BNMLINK)', what: 'Untuk aduan tentang cara bank atau e-dompet melayan anda.', link: { url: 'https://www.bnm.gov.my/complaints', text: 'bnm.gov.my/complaints' } },
        { name: 'Jabatan Bantuan Guaman', what: 'Bantuan guaman kerajaan untuk mereka yang tidak mampu mengupah peguam. Jabatan akan bertanya tentang pendapatan dan harta anda sebelum bersetuju membantu. Tanya sama ada jabatan boleh membantu kes anda.' },
        { name: 'Pusat Bantuan Guaman Majlis Peguam', what: 'Dikendalikan oleh Badan Peguam Malaysia di Semenanjung Malaysia untuk mereka yang tidak mampu mengupah peguam. Tanya sama ada pusat boleh membantu kes anda.' },
        { name: 'Semak Mule', what: 'Laman web polis untuk menyemak nombor akaun bank atau nombor telefon sebelum anda membayar sesiapa. Keputusan yang bersih tidak membuktikan akaun itu selamat.', link: { url: 'https://semakmule.rmp.gov.my/', text: 'semakmule.rmp.gov.my' } },
      ],
      sources: cite('bnm', 'bnmAr', 'bnmComplaints', 'semak'),
    },
    {
      id: 'you',
      label: 'Untuk anda',
      heading: 'Jika anda rasa tertekan',
      body: `Scammer bergerak secara terancang dan mereka sangat berpengalaman. Menjadi mangsa bukan sesuatu yang memalukan, dan tidak perlu disembunyikan. Ceritakan apa yang berlaku kepada seseorang yang anda percayai.

Jika anda rasa tidak mampu menanggungnya, atau terfikir untuk mencederakan diri, bercakaplah dengan seseorang sekarang.`,
      places: [
        { name: 'Befrienders Kuala Lumpur', what: 'Sokongan emosi melalui telefon.', phone: TEL.befrienders },
        { name: 'Talian HEAL', what: 'Talian kesihatan mental Kementerian Kesihatan.', phone: TEL.heal },
      ],
      sources: cite('rtm'),
    },
  ],
  about: {
    label: 'Tentang halaman ini',
    heading: 'Apakah halaman ini, dan siapa yang menyemaknya',
    what: 'Halaman ini memberi maklumat umum tentang langkah rasmi pertama selepas scam di Malaysia. Ia bukan nasihat guaman, dan tidak dapat memberitahu apa yang akan berlaku dalam kes anda sendiri.',
    change: 'Nombor telefon dan prosedur boleh berubah. Jika apa-apa di sini berbeza daripada apa yang diberitahu oleh 997, bank atau polis semasa anda sendiri menghubungi atau mengunjungi mereka, ikut arahan mereka. Jangan ikut arahan sesiapa yang menelefon anda.',
    counting: 'Kami mengira berapa kali halaman ini dibuka, berapa kali butang Hubungi 997 ditekan, dan jawapan kepada soalan di bawah. Kami tidak merekodkan siapa anda. [Apa yang kami rekodkan, selengkapnya](/bantuan-scam/tentang#privacy).',
    publisher: 'Diterbitkan oleh Lawgistics Malaysia. [Siapa di sebalik halaman ini](/bantuan-scam/tentang#who).',
    report: 'Ada yang salah atau sudah lapuk? Tulis kepada',
  },
  site: {
    path: '/bantuan-scam/tentang',
    title: 'Tentang halaman bantuan awal scam, dan privasi anda',
    description: 'Siapa yang menerbitkan halaman bantuan awal scam, bagaimana halaman itu disemak, dan apa yang direkodkan: kiraan sahaja, tiada butiran peribadi dan tiada kuki.',
    back: 'Kembali ke langkah pertama',
    sections: [
      {
        id: 'who',
        heading: 'Siapa yang menerbitkannya',
        body: `Halaman bantuan awal scam diterbitkan oleh Lawgistics Malaysia. Lawgistics menerangkan keputusan mahkamah Malaysia dalam bahasa yang mudah untuk orang ramai.

Lawgistics juga sebuah perniagaan. Lawgistics menyediakan perkhidmatan kepada peguam dan merujukkan urusan guaman kepada peguam dalam rangkaiannya, dan dibina bersama sebuah firma guaman di Kuala Lumpur.

Halaman itu tidak merujukkan anda kepada mana-mana peguam, dan tidak mengiklankan mana-mana peguam atau firma guaman. Tiada sesiapa yang dinamakan pada halaman itu membayar untuk disenaraikan.`,
      },
      {
        id: 'checked',
        heading: 'Bagaimana halaman itu disemak',
        body: `Seorang peguam membaca setiap baris halaman bantuan awal scam dan menyemaknya dengan sumbernya sebelum halaman itu diterbitkan, dan nama peguam itu dipaparkan pada halaman tersebut. Peguam yang sama membaca halaman ini. Jika mana-mana baris pada salah satu halaman diubah, kedua-duanya diturunkan sehingga seorang peguam menyemak teks yang baharu.

Kami berhasrat menyemak semula seluruh halaman sekurang-kurangnya setiap 90 hari. Tarikh semakan terakhir dipaparkan pada halaman itu.

Halaman itu memberi maklumat umum. Ia bukan nasihat guaman, dan peguam yang dinamakan pada halaman itu tidak bertindak bagi pihak anda.`,
      },
      {
        id: 'privacy',
        heading: 'Apa yang kami rekodkan',
        body: `Kami tidak meminta sebarang butiran peribadi. Tiada apa-apa yang perlu diisi dan tiada pendaftaran.

Kami mengira:

- berapa kali halaman itu dibuka
- berapa kali butang Hubungi 997 ditekan
- berapa ramai pembaca menjawab ya, dan berapa ramai menjawab tidak, kepada soalan “Adakah halaman ini membantu?”

Bagi setiap kiraan, kami merekodkan hari dan masa. Jika anda sampai ke sini melalui pautan di laman web lain, kami juga merekodkan nama laman web itu, contohnya enjin carian. Jika pautan itu datang daripada organisasi yang bekerjasama dengan kami, kami merekodkan nama organisasi itu. Kami tidak merekodkan alamat halaman yang anda buka sebelum itu.

Rekod ini tidak menunjukkan siapa anda.

Halaman-halaman ini tidak menggunakan kuki (cookies). Jika pelayar anda menghantar isyarat “Do Not Track” atau “Global Privacy Control”, lawatan anda tidak dikira.

Pelayan kami melihat alamat internet (alamat IP) anda, seperti pelayan setiap laman web. Kami menggunakannya hanya untuk mengehadkan trafik automatik. Alamat itu kekal dalam ingatan pelayan tidak lebih daripada 15 minit selepas kali terakhir anda menggunakan halaman itu, dan tidak sekali-kali ditulis ke dalam rekod kami. Syarikat yang mengehos halaman itu mungkin menyimpan log teknikalnya sendiri.

Apabila anda menekan nombor telefon, telefon anda sendiri yang membuat panggilan. Kami tidak terlibat dalam panggilan itu dan tidak mengetahui nombor anda. Pautan ke laman web lain membawa anda ke laman web itu, yang mempunyai peraturan privasinya sendiri.`,
      },
    ],
    contact: {
      id: 'contact',
      heading: 'Beritahu kami jika ada yang salah',
      reply: 'Jika anda menulis kepada kami, kami menggunakan alamat e-mel anda hanya untuk membalas kepada anda.',
      limits: 'Kami tidak dapat memberi nasihat tentang kes anda sendiri. Organisasi yang disenaraikan di bawah “Di mana ada bantuan percuma” boleh memberitahu apa yang dapat mereka lakukan.',
    },
  },
  ui: {
    skip: 'Terus ke kandungan',
    checkedBy: 'Disemak oleh',
    lastChecked: 'Kali terakhir disemak',
    languageCheckedBy: 'Bahasa Malaysia disemak oleh',
    draft: 'Draf. Teks ini belum disemak oleh peguam.',
    terms: { what: 'Apakah ini', checked: 'Semakan', counting: 'Apa yang kami kira', publisher: 'Penerbit' },
    sources: 'Sumber',
    feedback: { question: 'Adakah halaman ini membantu?', yes: 'Ya', no: 'Tidak', thanks: 'Terima kasih. Itu sahaja yang kami rekodkan: satu jawapan ya atau tidak.' },
    notFound: 'Tiada halaman di alamat ini.',
  },
};

export const PAGES = { en: EN, ms: MS };

/**
 * Points for the reviewing lawyer, kept beside the text they concern. Readers never see these, and they are not
 * part of the content hash. Keys are section ids; "all" applies to the whole page, "ms" to the Bahasa Malaysia text
 * and "site" to the about-and-privacy page.
 */
export const REVIEW_NOTES = {
  all: [
    'Every source was found by web search on 5 December 2026. None of the pages could be opened from the build environment, so each line rests on a search summary of its source. Open every source and confirm it says what the line says.',
    'The page tells readers it is published by Lawgistics Malaysia. Confirm who the publisher of this service is: Lawgistics, or the firm.',
    'Lawgistics also runs a platform that refers matters to lawyers. Confirm nothing on this page promotes it. The service rule is no promotion of the platform or its lawyers on these pages.',
    'Search engines and AI assistants are also handed the page in a labelled, machine-readable form: the four steps in full, the 997 number, the sources, the reviewing lawyer’s name and role, and the date of the check. It is built from the words on the page and from the sign-off record, and adds nothing to them. Confirm that the reviewing lawyer agrees to be named there, as on the page.',
  ],
  ms: [
    'The Bahasa Malaysia text was written by software. A fluent reader must check every line against the English before it is signed off.',
    'Confirm the official Bahasa Malaysia names: "Pusat Respons Scam Kebangsaan" (the name "Pusat Respons Penipuan Kebangsaan" also appears on official pages) and "Perkhidmatan Ombudsman Pasaran Kewangan".',
  ],
  site: [
    'The about-and-privacy page was drafted by software, like the rest. It says who publishes the scam first aid page, how it is checked and what it records. Every sentence is a statement the publisher makes about itself. Confirm each one with the publisher.',
    '"Who publishes it" restates what the publication’s About page says: that Lawgistics provides services to lawyers, refers legal matters to lawyers in its network, and is built with a law firm in Kuala Lumpur. It is there so that a reader knows the publisher’s interest. Confirm each fact, and decide whether to keep the paragraph. Confirm too that nobody named on the scam first aid page has paid to be listed, or cut that sentence.',
    '"We aim to check the whole page again at least every 90 days." The workspace lists the page for a recheck after 90 days and leaves it up. Confirm the publisher will keep to this, or change the sentence.',
    '"What we record" was written from the software as built: the counts, the day and time, the name of the website a reader came from, a listed partner’s name, no cookies, and an internet address that stays in memory for at most 15 minutes after the reader last uses the page, to limit automated traffic. Confirm with the hosting company what its own logs keep and for how long, then say so in place of "may keep technical logs of its own".',
    'The Personal Data Protection Act asks for written notices in Bahasa Malaysia and English, and this page is in both. Confirm whether the Act applies to pages that collect no personal data. Confirm also whether a reader who writes to the contact email must be told more than "we use your email address only to reply to you", for example how long messages are kept.',
  ],
  call: [
    'Hours. Bank Negara and NFCC pages reportedly still give 8am to 8pm. The government page reportedly lists 24 hours, daily. Ministers said in July 2025, February 2026 and March 2026 that 997 runs 24 hours, and a bank said the same in a public post in May 2026. The page states no hours and tells readers to call their bank if they cannot get through. Confirm the current hours and decide whether to state them.',
    'The 24-hour window. The government page reportedly says to call within 24 hours of discovering the scam. Bank Negara reportedly says within 24 hours of the incident. Confirm the wording. The page does not say whether a person should still call 997 after 24 hours; a bank’s guidance says to report to the bank even then. Confirm with the centre, and have the page say so one way or the other.',
    'The list of what to have ready comes from secondary sources (a 2023 Daily Express report and a consumer blog). No official checklist was found. Confirm it with the centre, or cut it.',
    '"It is not for checking on an earlier report" rests on a bank document dated October 2022. Confirm it. The same line says 997 also takes reports of callers who claim to be from the NSRC, so that it does not contradict "hang up and call 997 yourself". Confirm that too.',
    '"Police have said the NSRC does not phone people" rests on police statements reported by The Star on 9 May 2024 and by Sinar Harian. NFCC reportedly says the centre may contact a person after they have reported, and reports in July 2025 said the police would run the centre from September 2025. Confirm the line still holds.',
    'Whether a call to 997 is free was not confirmed, so the page does not say so.',
    'The line under the call button ("If you installed an app the scammer sent...") sits there so that a reader sees it before the first call. No Malaysian official source was found for it on 5 December 2026. Maybank’s public guidance reportedly says to remove the app, change the banking password and use its kill switch. Singapore’s police say to switch the phone to flight mode and check accounts from another device. Confirm the line with a bank’s fraud team or with CyberSecurity Malaysia, or cut it.',
  ],
  bank: [
    'The words to say were drafted for this page. They are not an official script. Confirm that asking a bank to "stop or recall" a payment is accurate for DuitNow transfers, cards and e-wallets.',
    'Kill switch. Bank Negara reportedly required banks to offer one in 2023. Confirm every bank still has one, or soften the sentence. Also confirm that a person whose phone the scammer may control should still open the banking app to use it; Maybank reportedly tells victims of app scams to use its kill switch.',
  ],
  police: [
    'This is the main open point. Ministers said in July 2025 and March 2026 that a call to 997 is treated as a police report. NFCC and bank pages reportedly still say a report must be made at a station within 24 hours, and that police cannot follow up without one. A search on 5 December 2026 found no later announcement. The page tells readers to ask the 997 officer, and to go to a station if unsure. Confirm the current rule with the police or the centre, then rewrite this step so it says one thing.',
    'The deadline. The sources reportedly say "within 24 hours" or "as soon as possible", and do not say what the 24 hours run from. The page says "as soon as you can. Do not leave it longer than 24 hours." Confirm the limit and what it runs from.',
    'Confirm what a person should take to the station. "IC or passport" is there for readers who are not citizens.',
  ],
  evidence: [
    'Only "screenshots of conversations" comes from a source. The rest of the list is general good practice. Confirm nothing in it could hinder an investigation.',
    'The page tells readers not to delete chats, messages or the call log. It does not say whether to remove an app the scammer sent. Maybank and CelcomDigi reportedly say to remove such an app at once; the police may want the phone as it is. Decide what the page should say.',
  ],
  second: [
    'Check the police statement against the Malay Mail report of 13 April 2026 and The Star reports of October 2024 and December 2025.',
    'The Malaysian Bar directory lists advocates and solicitors in Peninsular Malaysia, and the page says so. Add the Sabah Law Society and the Advocates Association of Sarawak if they have public directories. Until then a reader in Sabah or Sarawak has no directory to check.',
    '"Call the firm on the number listed there" assumes the directory shows each firm’s telephone number. Confirm that it does.',
    '"Move your money to another account to keep it safe" is advice drafted for this page. Confirm it matches what Bank Negara and the banks say.',
    'Police reportedly said in September 2025 that the NSRC has no social media accounts, and that Facebook pages using its name are fake. Consider adding a line that says so.',
  ],
  help: [
    'Financial Markets Ombudsman Service. Confirm that it is free, the time limit to file and the claim limit. The page gives no figures and no web address. Add the address once confirmed.',
    'BNMLINK. Confirm the web address and decide whether to give the telephone number.',
    'Legal Aid Department and Bar Council Legal Aid Centres. Confirm whether either takes scam cases, and add contact details. "It will ask what you earn and own" stands for the department’s means test: confirm it. Add the legal aid bodies for Sabah and Sarawak. Consider naming the National Legal Aid Foundation for people accused of lending their account.',
    'Semak Mule. Confirm the address.',
  ],
  you: [
    'Which crisis line to name is an open decision in the 90-day plan. This draft names Befrienders Kuala Lumpur (03-7627 2929) and Talian HEAL (15555). Confirm both numbers and their hours with each service, and ask them before listing them.',
  ],
};

/* ---------- share picture ---------- */

/** Where the share pictures live. They are kept out of the public folder so that they are served only while their page is public. */
export const CARD_DIR = fileURLToPath(new URL('./cards/scam-help', import.meta.url));

/** The words on a language's share picture. All of them are part of the page text. */
export function cardText(lang) {
  const page = PAGES[lang];
  return { label: page.label, title: page.title, verb: page.call.verb, number: page.call.number.text, who: page.call.who };
}

/**
 * Read a language's share picture from a folder, or null. A picture is used only if it was drawn with the page's
 * current words, so a card can never say something the page does not.
 * Redraw the pictures with `node scripts/scam-share-cards.mjs`.
 */
export function readCard(dir, lang) {
  try {
    const drawn = JSON.parse(fs.readFileSync(path.join(dir, 'text.json'), 'utf8'))[lang];
    if (JSON.stringify(drawn) !== JSON.stringify(cardText(lang))) return null;
    return fs.readFileSync(path.join(dir, `${lang}.png`));
  } catch {
    return null;
  }
}
const CARDS = Object.fromEntries(LANGS.map((l) => [l, readCard(CARD_DIR, l)]));
/** The share picture for a language as PNG bytes, or null if there is none that matches the text. */
export const shareCard = (lang) => CARDS[lang] || null;

/* ---------- text version ---------- */

const sha = (data) => crypto.createHash('sha256').update(data).digest('hex');
/** A short fingerprint of a value. */
export function hashOf(value) {
  return sha(JSON.stringify(value)).slice(0, 12);
}

/** The language the others are checked against. */
export const REFERENCE_LANG = 'en';

/**
 * The text version of one language: a short fingerprint of everything a sign-off of that language covers.
 *
 * It covers every word, number and address of that language's page, and the share picture, which the public sees
 * under the same sign-off. Bahasa Malaysia is signed off as checked against the English, so its version covers the
 * English text as well: correct the English and the Bahasa Malaysia page comes down too, until it has been checked
 * against the new English and signed off again.
 */
export function versionOf(lang, pages = PAGES, cards = CARDS) {
  const own = { page: pages[lang], card: cards[lang] ? sha(cards[lang]) : null };
  return hashOf(lang === REFERENCE_LANG ? own : { ...own, against: hashOf(pages[REFERENCE_LANG]) });
}
const HASHES = Object.fromEntries(LANGS.map((l) => [l, versionOf(l)]));
export const contentHash = (lang) => HASHES[lang];

/**
 * The address of a language's share picture. It carries the text version, so a page that is signed off again with
 * new words gets a new picture address and no chat app goes on showing the old picture for it.
 * The picture answers only while its page is public. A preview that a chat app made earlier stays in that chat and
 * in the app's own store; nothing on this server can recall it.
 */
export const cardPath = (lang) => `${PAGES[lang].path}/share-${contentHash(lang)}.png`;

/** Every source a language's page cites, once each, in the order first used. */
export function pageSources(lang) {
  const seen = new Map();
  for (const s of PAGES[lang].sections) for (const x of s.sources) if (!seen.has(x.url)) seen.set(x.url, x);
  return [...seen.values()];
}

/** Where one language's page stands: its latest sign-off, and whether the public may see it. */
export function status(lang, nowDate = new Date()) {
  const signoff = latestSignoff(PAGE, lang);
  return { lang, hash: contentHash(lang), signoff, ...signoffState(signoff, contentHash(lang), nowDate) };
}

/** The languages whose page is public right now. Never throws: a page that cannot be checked is treated as not public. */
export function liveLangs() {
  try {
    return LANGS.filter((l) => status(l).live);
  } catch {
    return [];
  }
}

/* ---------- where the pages live ---------- */

/**
 * The pages can be given a web address of their own (SCAM_HELP_URL). That address then answers with these pages and
 * nothing else, and the publication's addresses for them send readers there.
 * `origin` is the address the pages live at. `linkTo` is how a page of the publication links to one of them:
 * the whole address when they live elsewhere, the path alone when they are part of the same site.
 */
export const origin = () => config.scamHelpUrl || config.siteUrl;
export const linkTo = (path) => config.scamHelpUrl + path;

/* ---------- partner links ---------- */

/**
 * Names for partner links. A link such as /scam-help?utm_source=legal-aid-kl shows how many readers a partner sends.
 * The page promises to record nothing about the reader, and a link's tag could carry anything: an IC number, a
 * phone number, a name. So a tag is stored only if it is one of the names an editor has listed in the workspace.
 * A name is lower-case words joined by hyphens, with no digits.
 */
export const PARTNER_NAME = /^[a-z]{2,20}(-[a-z]{2,20}){0,3}$/;
export const PARTNERS_KEY = 'scam_partners';
export const MAX_PARTNERS = 40;

/** Turn what an editor typed (one name per line, or separated by commas or spaces) into a list, and say which entries cannot be used. */
export function parsePartners(text) {
  const typed = String(text || '').split(/[\s,]+/).map((s) => s.trim().toLowerCase()).filter(Boolean);
  const names = [...new Set(typed.filter((n) => PARTNER_NAME.test(n)))];
  return { names: names.slice(0, MAX_PARTNERS), rejected: [...new Set(typed.filter((n) => !PARTNER_NAME.test(n)))], tooMany: names.length > MAX_PARTNERS };
}

/** The partner names on the workspace's list. Never throws: if the list cannot be read, no tag is trusted. */
export function partners() {
  try {
    return parsePartners(getSetting(PARTNERS_KEY)).names;
  } catch {
    return [];
  }
}
