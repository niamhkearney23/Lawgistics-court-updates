/* ==========================================================================
   Lawgistics, runtime configuration
   apiBase '/api' is proxied by serve.py to https://lawgistics.my/api so the
   browser only ever makes same-origin requests (no CORS involved).
   Set remote:false to force pure demo mode (seed data + localStorage).
   ========================================================================== */

window.LG_CONFIG = {
  apiBase: '/api',
  remote: true,

  // Beta. One switch drives the banner, every price label, and the checkout
  // copy. Keeping them in separate files is how the site ended up telling
  // people everything was free and then showing RM 149 at the payment step.
  // Set active:false when beta ends and the standard prices come back.
  beta: {
    active: true,
    // Scoped deliberately. Lawyers and paralegals in the network charge real
    // professional fees for real work, and a banner cannot waive those.
    banner: 'Our own templates and tools are free while we are testing.',
    feeNote: 'Fees charged by a lawyer or paralegal for work they carry out are separate and agreed with them directly.',
    priceLabel: 'Free',
    afterBetaNote: 'RM 149 after beta'
  },

  // Paste your Calendly event link here (e.g. 'https://calendly.com/yourname/10min')
  // and the free intake call section embeds live scheduling automatically.
  calendlyUrl: '',

  // Lawgistics Academy runs on its own platform (Next.js + Supabase, hosted
  // separately). Paste its URL here and the Academy page links out to it.
  // Left blank, no link is shown, so there is never a dead button.
  academyUrl: '',

  // Paste the full Instagram profile URL (e.g. 'https://www.instagram.com/lawgistics.my').
  // Left blank, the footer simply omits the social block rather than showing a dead link.
  instagramUrl: '',

  // Named lawyers shown in the homepage trust block. The block stays hidden
  // until at least one entry is added, so nothing unverified is ever claimed.
  // photo: a path such as 'assets/img/mathew.jpg', or '' for initials.
  lawyers: [
    {
      name: 'Mathew Philip',
      role: 'Reviewing lawyer',
      firm: 'Messrs Thomas Philip, Advocates & Solicitors',
      // Left blank deliberately: the commented draft carried a literal
      // "admitted 20XX", which would have published a placeholder. Fill in the
      // real year and it appears under his name.
      admission: '',
      photo: '',
      note: 'Reviews the employment, contract and debt recovery templates.'
    }
  ],
  lawyersNote: 'Every template is drafted and reviewed by a Malaysian advocate and solicitor before it is published.',

  // n8n webhook endpoints. Paste the Production URL from each n8n workflow's
  // Webhook node. Leave blank to disable, the site works exactly the same
  // either way, and a failed webhook never blocks the user.
  // See automation/README.md for setup.
  n8n: {
    enquiry: '',        // 01-enquiry-triage, new enquiry / intake / independent
    review: '',         // 02-document-review-loop, review requested or status changed
    documentCreated: '', // optional: fires when a document is unlocked
    academy: '',        // 06-academy-milestone, learner completes a level
    quiz: ''            // 07-daily-quiz, new subscriber + the 7am send
  },

  // Store collection key -> Payload REST slug
  slugs: {
    users: 'users',
    media: 'media',
    faqs: 'faqs',
    insights: 'insights',
    insightCategories: 'insight-categories',
    reviews: 'reviews',
    contactSubmissions: 'contact-submissions',
    enquirySubmissions: 'enquiry-submissions',
    newsletterLeads: 'newsletter-leads',
    categories: 'categories',
    templates: 'templates',
    documentsToReview: 'documents-to-review',
    cases: 'cases',
    books: 'books',
    learnTracks: 'learn-tracks',
    academyLevels: 'academy-levels',
    assistantTraining: 'assistant-training',
    quizQuestions: 'quiz-questions',
    quizSubscribers: 'quiz-subscribers'
  },

  /* Collections that exist in the ADMIN schema but have not been created on
     the live Payload backend yet. Requesting them returns 404 on every page
     load of every page, six wasted round trips that also bury real errors in
     the console. They are served from seed data instead, which is exactly
     what happened before, minus the failed request.

     When a collection is created in live Payload, delete it from this list
     and it hydrates with no other code change. Verify with:
       curl -s -o /dev/null -w "%{http_code}" https://lawgistics.my/api/cases
     404 means still absent, 403 means it exists but denies anonymous reads
     (that is the normal state for the collections already live). */
  localOnly: [
    'cases', 'books', 'learnTracks',
    'academyLevels', 'assistantTraining', 'quizQuestions'
  ],

  globals: {
    pricing: 'pricing'
  }
};
