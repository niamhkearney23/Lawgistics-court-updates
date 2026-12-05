import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { latestSignoff } from './repo.js';
import { signoffState } from './workflow.js';

/**
 * Scam first aid: one page, in English and Bahasa Malaysia, for a person who has just lost money to a scam.
 *
 * Everything a reader sees on the page is in PAGES below, and nowhere else. Each language has a content hash.
 * A named lawyer signs off one exact text, recorded against its hash, in the workspace. Change a word here
 * and the hash changes, so the page comes down until that text is signed off again.
 *
 * The page gives general information and official first steps only. It takes no personal details, and it
 * carries nothing that promotes Lawgistics, its platform or any lawyer.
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
  seoTitle: 'Scammed in Malaysia? What to do in the first hour',
  description:
    'Just lost money to a scam in Malaysia? Call 997, then your bank. The first steps in plain language: what to say, what to keep, where free help is, and how to avoid being scammed a second time.',
  label: 'Scam first aid',
  intro: 'If a scammer has your money, call now. The sooner the banks know, the better the chance of stopping it.',
  call: {
    verb: 'Call',
    number: TEL.nsrc,
    who: 'National Scam Response Centre',
    fallback: 'Cannot get through? Call your bank’s fraud line. The number is on the back of your card and in your banking app.',
  },
  pledge: 'This page is free. Nobody from Lawgistics will ask you for money, your name, your IC number or your bank details. There is nothing to fill in.',
  switchTo: { lang: 'ms', label: 'Bahasa Malaysia' },
  sections: [
    {
      id: 'call',
      label: 'Step 1',
      heading: 'Call 997',
      body: `997 is the National Scam Response Centre. It links the police, Bank Negara Malaysia and the banks, so that your report can reach the bank that received your money while the money may still be there.

Call as soon as you notice. The official guidance is to call within 24 hours. If more time has passed, still report it to your bank and to the police.

Have these ready if you can. Do not wait to find everything before you call.

- Your bank and your account number
- The date, time and amount of each payment
- The account number, bank or e-wallet the money went to
- The scammer’s phone number, username or link
- What happened, in order, in a few sentences

You call 997. If someone phones you and says they are from the centre, hang up and call 997 yourself. The officer will not ask for your password, PIN or one-time code (TAC or OTP). Do not give those to anyone.`,
      note: '997 is for a scam that has just happened. It is not for checking on an earlier report.',
      sources: cite('bnm', 'gov', 'nfcc', 'hlb', 'sinar'),
    },
    {
      id: 'bank',
      label: 'Step 2',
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

Many banking apps have a “kill switch” that freezes your own account at once. If you cannot reach the bank quickly, use it.

If you installed an app from a link the scammer sent, or let them control your phone, make these calls from another phone if you can.`,
      sources: cite('bnm', 'hlb', 'abm'),
    },
    {
      id: 'police',
      label: 'Step 3',
      heading: 'Make a police report',
      body: `Ask the 997 officer whether your call has been recorded as a police report. If the answer is no, or you are not sure, go to the nearest police station within 24 hours.

Take your IC, your payment records and your screenshots. Keep the report number and a copy of the report. Your bank and other bodies will ask for them.`,
      sources: cite('nfcc', 'bnm', 'hlb', 'star997', 'starFahmi'),
    },
    {
      id: 'evidence',
      label: 'Step 4',
      heading: 'Keep the evidence',
      body: `Stop replying to the scammer, but do not delete anything. Save the chat before you block them.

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
      body: `After one scam, expect a second. Police have warned that people posing as lawyers, law firms, “recovery agents”, bank officers, police or staff of the scam centre contact victims, or advertise on Facebook and TikTok, and promise to recover the money for a fee.

- Police say no person or agency can guarantee to get scam money back, least of all for a fee.
- The scam centre does not phone people out of the blue. If a caller says they are from the centre, hang up and call 997 yourself.
- If a caller tells you to move your money to another account to keep it safe, hang up.
- Before you pay anyone who says they are a lawyer, look them up yourself. The Malaysian Bar’s [Legal Directory](https://legaldirectory.malaysianbar.org.my/) lists lawyers in Peninsular Malaysia. Do not use a link they send you.

Getting the money back is not certain. Acting fast gives you the best chance.`,
      sources: cite('mmDouble', 'starFirms', 'starRecovery', 'abm', 'sinar', 'bar', 'bnmAr'),
    },
    {
      id: 'help',
      label: 'Free help',
      heading: 'Where free help is',
      places: [
        { name: 'National Scam Response Centre', what: 'For a scam that has just happened.', phone: TEL.nsrc },
        { name: 'Your bank', what: 'To report the fraud, block your account and make a formal complaint. Use the number on your card.' },
        { name: 'Financial Markets Ombudsman Service', what: 'If you disagree with your bank’s final answer, this service can review the dispute. It is free. You must complain to your bank first, and there are time limits and claim limits.' },
        { name: 'Bank Negara Malaysia (BNMLINK)', what: 'For complaints about how a bank or e-wallet has treated you.', link: { url: 'https://www.bnm.gov.my/complaints', text: 'bnm.gov.my/complaints' } },
        { name: 'Legal Aid Department (Jabatan Bantuan Guaman)', what: 'Government legal aid for people who meet its means test. Ask whether it can help with your case.' },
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
    change: 'Phone numbers and procedures change. If anything here differs from what an officer tells you, follow the officer.',
    counting: 'We count how many times this page is opened, how many times the Call 997 button is tapped, and the answers to the question below. We do not record who you are. [Privacy notice](/privacy).',
    publisher: 'Published by Lawgistics Malaysia. [Who is behind Lawgistics](/about#who).',
    report: 'Seen something wrong or out of date? Write to',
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
  },
};

const MS = {
  path: '/bantuan-scam',
  shortPath: '/kena-scam',
  title: 'Kena scam? Buat ini sekarang.',
  seoTitle: 'Kena scam di Malaysia? Apa yang perlu dibuat dalam jam pertama',
  description:
    'Baru kehilangan wang akibat scam di Malaysia? Hubungi 997, kemudian bank anda. Langkah pertama dalam bahasa yang mudah: apa yang perlu dikatakan, apa yang perlu disimpan, di mana ada bantuan percuma, dan cara mengelak ditipu kali kedua.',
  label: 'Bantuan awal scam',
  intro: 'Jika wang anda sudah jatuh ke tangan scammer, hubungi sekarang. Lebih cepat pihak bank tahu, lebih besar peluang untuk menyekat wang itu.',
  call: {
    verb: 'Hubungi',
    number: TEL.nsrc,
    who: 'Pusat Respons Scam Kebangsaan (NSRC)',
    fallback: 'Tidak dapat menghubungi 997? Hubungi talian penipuan bank anda. Nombornya ada di belakang kad dan di dalam aplikasi bank anda.',
  },
  pledge: 'Halaman ini percuma. Tiada sesiapa daripada Lawgistics akan meminta wang, nama, nombor kad pengenalan atau butiran bank anda. Tiada apa-apa yang perlu diisi.',
  switchTo: { lang: 'en', label: 'English' },
  sections: [
    {
      id: 'call',
      label: 'Langkah 1',
      heading: 'Hubungi 997',
      body: `997 ialah talian Pusat Respons Scam Kebangsaan (NSRC). Pusat ini menghubungkan polis, Bank Negara Malaysia dan bank-bank, supaya laporan anda sampai kepada bank yang menerima wang anda semasa wang itu mungkin masih ada di sana.

Hubungi sebaik sahaja anda sedar. Panduan rasmi ialah menghubungi dalam masa 24 jam. Jika sudah lebih lama, tetap laporkan kepada bank anda dan kepada polis.

Sediakan maklumat ini jika boleh. Jangan tunggu sehingga semuanya lengkap sebelum menelefon.

- Nama bank dan nombor akaun anda
- Tarikh, masa dan jumlah setiap bayaran
- Nombor akaun, bank atau e-dompet yang menerima wang itu
- Nombor telefon, nama pengguna atau pautan scammer
- Apa yang berlaku, mengikut urutan, dalam beberapa ayat

Anda yang menghubungi 997. Jika ada orang menelefon anda dan mengaku daripada NSRC, letak telefon dan hubungi 997 sendiri. Pegawai tidak akan meminta kata laluan, nombor PIN atau kod sekali guna (TAC atau OTP) anda. Jangan berikannya kepada sesiapa pun.`,
      note: '997 adalah untuk scam yang baru berlaku. Talian ini bukan untuk menyemak status laporan terdahulu.',
      sources: cite('bnm', 'govMs', 'nfccMs', 'hlb', 'sinar'),
    },
    {
      id: 'bank',
      label: 'Langkah 2',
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

Banyak aplikasi bank mempunyai “kill switch” yang membekukan akaun anda sendiri serta-merta. Jika anda tidak dapat menghubungi bank dengan cepat, gunakannya.

Jika anda memasang aplikasi daripada pautan yang dihantar oleh scammer, atau membenarkan mereka mengawal telefon anda, buat panggilan ini daripada telefon lain jika boleh.`,
      sources: cite('bnm', 'hlb', 'abm'),
    },
    {
      id: 'police',
      label: 'Langkah 3',
      heading: 'Buat laporan polis',
      body: `Tanya pegawai 997 sama ada panggilan anda telah direkodkan sebagai laporan polis. Jika jawapannya tidak, atau anda tidak pasti, pergi ke balai polis terdekat dalam masa 24 jam.

Bawa kad pengenalan, rekod bayaran dan tangkap layar anda. Simpan nombor laporan dan salinan laporan itu. Bank anda dan agensi lain akan memintanya.`,
      sources: cite('nfccMs', 'bnm', 'hlb', 'star997', 'starFahmi'),
    },
    {
      id: 'evidence',
      label: 'Langkah 4',
      heading: 'Simpan bukti',
      body: `Berhenti membalas mesej scammer, tetapi jangan padam apa-apa. Simpan perbualan itu sebelum anda menyekat mereka.

- Tangkap layar (screenshot) perbualan, profil, iklan dan laman web, yang menunjukkan nombor telefon, nama pengguna, pautan dan tarikh
- Resit bayaran dan penyata bank
- Nama dan nombor akaun yang anda bayar
- Log panggilan, SMS dan e-mel
- Nama mana-mana aplikasi atau fail yang mereka minta anda pasang
- Nombor rujukan daripada 997, bank anda dan polis

Tulis apa yang berlaku, mengikut urutan, hari ini juga, selagi anda masih ingat. Simpan salinan di tempat lain selain telefon anda.

Jangan hantar wang lagi. Jangan kongsi kata laluan, PIN atau kod sekali guna dengan sesiapa, tidak kira siapa pun mereka mengaku diri mereka.`,
      sources: cite('hlb', 'govMs'),
    },
    {
      id: 'second',
      label: 'Awas',
      heading: 'Sesiapa yang menawarkan untuk mendapatkan semula wang anda',
      body: `Selepas satu scam, jangkakan yang kedua. Polis telah memberi amaran bahawa ada pihak yang menyamar sebagai peguam, firma guaman, “ejen pemulihan wang”, pegawai bank, polis atau kakitangan NSRC. Mereka menghubungi mangsa, atau mengiklankan khidmat di Facebook dan TikTok, dan berjanji mendapatkan semula wang itu dengan bayaran.

- Polis menyatakan tiada individu atau agensi yang boleh menjamin wang scam dapat dikembalikan, lebih-lebih lagi dengan mengenakan bayaran.
- NSRC tidak menelefon orang secara tiba-tiba. Jika pemanggil mengaku daripada NSRC, letak telefon dan hubungi 997 sendiri.
- Jika pemanggil menyuruh anda memindahkan wang ke akaun lain supaya selamat, letak telefon.
- Sebelum membayar sesiapa yang mengaku peguam, semak sendiri nama mereka. [Direktori Guaman](https://legaldirectory.malaysianbar.org.my/) Badan Peguam Malaysia menyenaraikan peguam di Semenanjung Malaysia. Jangan gunakan pautan yang mereka hantar.

Tiada jaminan wang itu akan dapat dikembalikan. Bertindak pantas memberi peluang yang terbaik.`,
      sources: cite('mmDouble', 'starFirms', 'starRecovery', 'abm', 'sinar', 'bar', 'bnmAr'),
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
        { name: 'Jabatan Bantuan Guaman', what: 'Bantuan guaman kerajaan untuk mereka yang lulus ujian kemampuan. Tanya sama ada jabatan boleh membantu kes anda.' },
        { name: 'Pusat Bantuan Guaman Majlis Peguam', what: 'Dikendalikan oleh Badan Peguam Malaysia di Semenanjung Malaysia untuk mereka yang tidak mampu mengupah peguam. Tanya sama ada pusat boleh membantu kes anda.' },
        { name: 'Semak Mule', what: 'Laman web polis untuk menyemak nombor akaun bank atau nombor telefon sebelum anda membayar sesiapa. Keputusan yang bersih tidak membuktikan akaun itu selamat.', link: { url: 'https://semakmule.rmp.gov.my/', text: 'semakmule.rmp.gov.my' } },
      ],
      sources: cite('bnm', 'bnmAr', 'bnmComplaints', 'semak'),
    },
    {
      id: 'you',
      label: 'Untuk anda',
      heading: 'Jika anda rasa tertekan',
      body: `Scammer bekerja secara tersusun dan berpengalaman. Menjadi mangsa bukan sesuatu yang memalukan, dan tidak perlu disembunyikan. Ceritakan apa yang berlaku kepada seseorang yang anda percayai.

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
    change: 'Nombor telefon dan prosedur boleh berubah. Jika apa-apa di sini berbeza daripada arahan pegawai, ikut arahan pegawai.',
    counting: 'Kami mengira berapa kali halaman ini dibuka, berapa kali butang Hubungi 997 ditekan, dan jawapan kepada soalan di bawah. Kami tidak merekodkan siapa anda. [Notis privasi](/privacy) (dalam bahasa Inggeris).',
    publisher: 'Diterbitkan oleh Lawgistics Malaysia. [Siapa di sebalik Lawgistics](/about#who) (dalam bahasa Inggeris).',
    report: 'Ada yang salah atau sudah lapuk? Tulis kepada',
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
  },
};

export const PAGES = { en: EN, ms: MS };

/**
 * Points for the reviewing lawyer, kept beside the text they concern. Readers never see these, and they are not
 * part of the content hash. Keys are section ids; "all" applies to the whole page and "ms" to the Bahasa Malaysia text.
 */
export const REVIEW_NOTES = {
  all: [
    'Every source was found by web search on 5 December 2026. None of the pages could be opened from the build environment, so each line rests on a search summary of its source. Open every source and confirm it says what the line says.',
    'The page tells readers it is published by Lawgistics Malaysia. Confirm who the publisher of this service is: Lawgistics, or the firm.',
    'Lawgistics also runs a platform that refers matters to lawyers. Confirm nothing on this page promotes it. The service rule is no promotion of the platform or its lawyers on these pages.',
  ],
  ms: [
    'The Bahasa Malaysia text was written by software. A fluent reader must check every line against the English before it is signed off.',
    'Confirm the official Bahasa Malaysia names: "Pusat Respons Scam Kebangsaan" (the name "Pusat Respons Penipuan Kebangsaan" also appears on official pages) and "Perkhidmatan Ombudsman Pasaran Kewangan".',
    'The privacy notice and the About page are in English only, and this page links to both. The Personal Data Protection Act asks for written notices in Bahasa Malaysia and English. Confirm whether that applies to a page that collects no personal data.',
  ],
  call: [
    'Hours. Bank Negara and NFCC pages reportedly still give 8am to 8pm. Ministers said in July 2025, February 2026 and March 2026 that 997 runs 24 hours, and a bank said the same in a public post in May 2026. The page states no hours and tells readers to call their bank if they cannot get through. Confirm the current hours and decide whether to state them.',
    'The 24-hour window. The government page reportedly says to call within 24 hours of discovering the scam. Bank Negara reportedly says within 24 hours of the incident. Confirm the wording.',
    'The list of what to have ready comes from secondary sources (a 2023 Daily Express report and a consumer blog). No official checklist was found. Confirm it with the centre, or cut it.',
    '"It is not for checking on an earlier report" rests on a bank document dated October 2022. Confirm it.',
    '"The centre does not phone people out of the blue" rests on a police statement reported by Sinar Harian. NFCC reportedly says the centre may contact a person after they have reported. Confirm the wording.',
    'Whether a call to 997 is free was not confirmed, so the page does not say so.',
  ],
  bank: [
    'The words to say were drafted for this page. They are not an official script. Confirm that asking a bank to "stop or recall" a payment is accurate for DuitNow transfers, cards and e-wallets.',
    'Kill switch. Bank Negara reportedly required banks to offer one in 2023. Confirm every bank still has one, or soften the sentence.',
    '"Make these calls from another phone" is common bank advice for people who installed an app, but no official source was found. Confirm it, or cut it.',
  ],
  police: [
    'This is the main open point. Ministers said in July 2025 and March 2026 that a call to 997 is treated as a police report. NFCC and bank pages reportedly still say a report must be made at a station within 24 hours, and that police cannot follow up without one. A search on 5 December 2026 found no later announcement. The page tells readers to ask the 997 officer, and to go to a station if unsure. Confirm the current rule with the police or the centre, then rewrite this step so it says one thing.',
    'Confirm what a person should take to the station.',
  ],
  evidence: [
    'Only "screenshots of conversations" comes from a source. The rest of the list is general good practice. Confirm nothing in it could hinder an investigation.',
  ],
  second: [
    'Check the police statement against the Malay Mail report of 13 April 2026 and The Star reports of October 2024 and December 2025.',
    'The Malaysian Bar directory lists advocates and solicitors in Peninsular Malaysia, and the page says so. Add the Sabah Law Society and the Advocates Association of Sarawak if they have public directories. Until then a reader in Sabah or Sarawak has no directory to check.',
    '"Move your money to another account to keep it safe" is advice drafted for this page. Confirm it matches what Bank Negara and the banks say.',
  ],
  help: [
    'Financial Markets Ombudsman Service. Confirm that it is free, the time limit to file and the claim limit. The page gives no figures and no web address. Add the address once confirmed.',
    'BNMLINK. Confirm the web address and decide whether to give the telephone number.',
    'Legal Aid Department and Bar Council Legal Aid Centres. Confirm whether either takes scam cases, and add contact details. Add the legal aid bodies for Sabah and Sarawak. Consider naming the National Legal Aid Foundation for people accused of lending their account.',
    'Semak Mule. Confirm the address.',
  ],
  you: [
    'Which crisis line to name is an open decision in the 90-day plan. This draft names Befrienders Kuala Lumpur (03-7627 2929) and Talian HEAL (15555). Confirm both numbers and their hours with each service, and ask them before listing them.',
  ],
};

/** A short fingerprint of one language's reader-facing text. It identifies the exact text a sign-off covers. */
export function hashOf(page) {
  return crypto.createHash('sha256').update(JSON.stringify(page)).digest('hex').slice(0, 12);
}
const HASHES = Object.fromEntries(LANGS.map((l) => [l, hashOf(PAGES[l])]));
export const contentHash = (lang) => HASHES[lang];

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

/* ---------- share card ---------- */

/** Where the share pictures live. They are kept out of the public folder so that they are served only while their page is public. */
export const CARD_DIR = fileURLToPath(new URL('./cards/scam-help', import.meta.url));

/** The words on a language's share picture. All of them are part of the page text, so they are covered by its sign-off. */
export function cardText(lang) {
  const page = PAGES[lang];
  return { label: page.label, title: page.title, verb: page.call.verb, number: page.call.number.text, who: page.call.who };
}

/**
 * Read a language's share picture from a folder, or null. A picture is used only if it was drawn with the page's
 * current words, so a card can never say something the signed-off page does not.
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
/** The address of a language's share picture. It answers only while that language is public. */
export const cardPath = (lang) => `${PAGES[lang].path}/share.png`;
