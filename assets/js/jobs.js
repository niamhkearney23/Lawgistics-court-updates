/* ==========================================================================
   Lawgistics — legal roles, matched against your own profile

   The score is deliberately simple and shown in full: every role lists what
   it is looking for, and every point you are missing comes with somewhere to
   go and close it. A score with no explanation behind it is just a rejection
   with a number on it.

   The profile stays in this browser. Nothing is sent anywhere until a student
   applies to a real listing, at which point they are told what is shared.
   ========================================================================== */
(function (global) {
  'use strict';

  var STAGES = [
    { key: 'penultimate', label: 'Penultimate year' },
    { key: 'final',       label: 'Final year' },
    { key: 'graduated',   label: 'Graduated, doing CLP or KPLSM' },
    { key: 'awaiting',    label: 'Finished, looking for pupillage' }
  ];

  var AREAS = ['Corporate', 'Litigation', 'Contract & Commercial', 'Land & Property',
               'Employment', 'Criminal', 'Civil Procedure', 'Family'];

  // Everything here is something a person can go and do. Nothing about which
  // university they went to, which school, or what their name is.
  var HAVES = [
    { key: 'mooting',       label: 'I have mooted or done advocacy' },
    { key: 'internship',    label: 'I have done an internship or attachment' },
    { key: 'drafting',      label: 'I have drafted documents or clauses' },
    { key: 'bm',            label: 'I can draft or read in Bahasa Malaysia' },
    { key: 'mandarin',      label: 'I speak Mandarin' },
    { key: 'courtExposure', label: 'I have spent time in court' },
    { key: 'publication',   label: 'I have written something up or published' }
  ];

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function profileKey() {
    var s = null;
    try { s = global.Store && Store.session ? Store.session() : null; } catch (e) {}
    return 'lawgistics.jobprofile.' + (s ? s.email : 'guest');
  }

  function loadProfile() {
    var p = { stage: '', areas: [], have: [] };
    try { p = Object.assign(p, JSON.parse(localStorage.getItem(profileKey()) || '{}')); } catch (e) {}
    return p;
  }

  function saveProfile(p) {
    try { localStorage.setItem(profileKey(), JSON.stringify(p)); } catch (e) {}
  }

  /* Returns a percentage plus the wants split into met and missing, so the
     page can always show its working rather than just a number. */
  function scoreRole(role, profile) {
    var met = [], missing = [];
    role.wants.forEach(function (w) {
      var ok;
      if (w === 'areaMatch') {
        ok = role.areas.some(function (a) { return profile.areas.indexOf(a) !== -1; });
      } else {
        ok = profile.have.indexOf(w) !== -1;
      }
      (ok ? met : missing).push(w);
    });
    var pct = role.wants.length ? Math.round(met.length / role.wants.length * 100) : 0;
    // A stage the firm is not open to is a hard mismatch, not a low score:
    // telling a penultimate student they are a 70% fit for a role that will
    // not take them is worse than telling them plainly.
    var stageOk = !profile.stage || !role.stage || role.stage.indexOf(profile.stage) !== -1;
    return { pct: pct, met: met, missing: missing, stageOk: stageOk };
  }

  function band(pct) {
    if (pct >= 75) return { label: 'Strong fit', cls: 'is-strong' };
    if (pct >= 45) return { label: 'Worth applying', cls: 'is-mid' };
    return { label: 'Stretch', cls: 'is-low' };
  }

  global.LG_JOBMATCH = {
    stages: STAGES, areas: AREAS, haves: HAVES,
    load: loadProfile, save: saveProfile, score: scoreRole, band: band
  };

  /* ------------------------------------------------------------- render -- */
  function init() {
    var root = document.querySelector('[data-jobs]');
    if (!root || typeof LG_JOBS === 'undefined') return;

    var profile = loadProfile();
    var form = root.querySelector('[data-jobs-profile]');
    var list = root.querySelector('[data-jobs-list]');
    var count = root.querySelector('[data-jobs-count]');

    // ---- profile controls
    form.innerHTML =
      '<div class="field"><label for="jobStage">Where you are</label>' +
      '<select class="input" id="jobStage"><option value="">Select</option>' +
      STAGES.map(function (s) {
        return '<option value="' + s.key + '"' + (profile.stage === s.key ? ' selected' : '') +
               '>' + esc(s.label) + '</option>';
      }).join('') + '</select></div>' +
      '<div class="field"><label>Areas you want</label><div class="chip-row" data-areas>' +
      AREAS.map(function (a) {
        var on = profile.areas.indexOf(a) !== -1;
        return '<button type="button" class="chip' + (on ? ' is-on' : '') +
               '" data-area="' + esc(a) + '">' + esc(a) + '</button>';
      }).join('') + '</div></div>' +
      '<div class="field"><label>What you have done</label><div class="chip-row" data-haves>' +
      HAVES.map(function (h) {
        var on = profile.have.indexOf(h.key) !== -1;
        return '<button type="button" class="chip' + (on ? ' is-on' : '') +
               '" data-have="' + esc(h.key) + '">' + esc(h.label) + '</button>';
      }).join('') + '</div></div>';

    function toggle(arr, val) {
      var i = arr.indexOf(val);
      if (i === -1) arr.push(val); else arr.splice(i, 1);
      return arr;
    }

    form.addEventListener('click', function (e) {
      var b = e.target.closest('[data-area],[data-have]');
      if (!b) return;
      if (b.hasAttribute('data-area')) profile.areas = toggle(profile.areas, b.getAttribute('data-area'));
      else profile.have = toggle(profile.have, b.getAttribute('data-have'));
      b.classList.toggle('is-on');
      saveProfile(profile);
      paint();
    });

    form.addEventListener('change', function (e) {
      if (e.target.id !== 'jobStage') return;
      profile.stage = e.target.value;
      saveProfile(profile);
      paint();
    });

    /* First programme that closes this gap, if any. Deliberately returns
       nothing when the gap already has no free fix, so a paid option can
       never be the only thing a student is shown. */
    function progFor(want) {
      if (typeof LG_PROGRAMMES === 'undefined') return null;
      var d = LG_JOB_WANTS[want];
      if (!d || !d.fix) return null;
      for (var i = 0; i < LG_PROGRAMMES.length; i++) {
        if (LG_PROGRAMMES[i].closes.indexOf(want) !== -1) return LG_PROGRAMMES[i];
      }
      return null;
    }

    // ---- listings
    function paint() {
      var scored = LG_JOBS.roles.map(function (r) {
        return { role: r, s: scoreRole(r, profile) };
      });
      // Roles the firm will not consider at this stage go last, never hidden:
      // a student should still see what is out there and what it wants.
      scored.sort(function (a, b) {
        if (a.s.stageOk !== b.s.stageOk) return a.s.stageOk ? -1 : 1;
        return b.s.pct - a.s.pct;
      });

      var told = profile.stage || profile.areas.length || profile.have.length;
      count.textContent = told
        ? scored.length + ' role' + (scored.length === 1 ? '' : 's') + ', scored against your profile'
        : scored.length + ' role' + (scored.length === 1 ? '' : 's') + '. Fill in the profile above to see how you match.';

      list.innerHTML = scored.map(function (x) {
        var r = x.role, s = x.s, b = band(s.pct);
        var missing = s.missing.map(function (w) {
          var d = LG_JOB_WANTS[w] || { label: w, fix: '', href: '' };
          // The free route is written first and always. A programme is only
          // ever an addition to it, never a replacement, and it carries its
          // own disclosure if the firm behind it is connected to us.
          var prog = progFor(w);
          return '<li><b>' + esc(d.label) + '</b>' +
            (d.fix ? '<span>' + esc(d.fix) +
              (d.href ? ' <a href="' + esc(d.href) + '">Start here</a>' : '') + '</span>' : '') +
            (prog ? '<span class="job__prog">Or: <a href="' + esc(prog.href || '#') + '">' +
              esc(prog.name) + '</a>, ' + esc(prog.firm) +
              (prog.example ? ' <em>(not live yet)</em>' : '') +
              (prog.disclosure ? '<em class="job__disc">' + esc(prog.disclosure) + '</em>' : '') +
              '</span>' : '') +
            '</li>';
        }).join('');
        var met = s.met.map(function (w) {
          var d = LG_JOB_WANTS[w] || { label: w };
          return '<li>' + esc(d.label) + '</li>';
        }).join('');

        return '<article class="job">' +
          '<div class="job__head">' +
            '<div><h3>' + esc(r.title) + '</h3>' +
            '<p class="job__firm">' + esc(r.firm) + '</p></div>' +
            (told ? '<div class="job__score ' + b.cls + '"><b>' + s.pct + '</b><span>' + b.label + '</span></div>' : '') +
          '</div>' +
          '<div class="job__meta">' +
            '<span>' + esc(r.type) + '</span><span>' + esc(r.location) + '</span>' +
            '<span>' + esc(r.intake || '') + '</span>' +
            (r.example ? '<span class="badge-pill badge-pill--draft">Example listing</span>' : '') +
            (r.linkOut ? '<span class="badge-pill badge-pill--info">Listed on the firm\'s own site</span>' : '') +
          '</div>' +
          (!s.stageOk ? '<p class="job__stage">This firm is not taking applications at your stage for this role.</p>' : '') +
          (told ? '<div class="job__cols">' +
            (met ? '<div><h4>You already have</h4><ul class="job__met">' + met + '</ul></div>' : '') +
            (missing ? '<div><h4>What is missing</h4><ul class="job__gap">' + missing + '</ul></div>' : '') +
          '</div>' : '<p class="job__wants">Looking for: ' +
            r.wants.map(function (w) { return esc((LG_JOB_WANTS[w] || {}).label || w); }).join(', ') + '</p>') +
          '<div class="job__foot">' +
            (r.example
              ? '<span class="job__note">' + esc(r.note || '') + '</span>'
              // A link-out never copies the firm's own listing text onto this
              // page, it sends the visitor to read and apply on the firm's
              // own site. That avoids republishing someone else's posting and
              // never goes stale the way a scraped copy would.
              : r.linkOut
              ? '<a class="btn btn--primary" href="' + esc(r.sourceUrl || '#') + '" target="_blank" rel="noopener">See the role on their site</a>'
              : '<a class="btn btn--primary" href="' + esc(r.applyUrl || '#') + '">Apply</a>') +
          '</div>' +
        '</article>';
      }).join('');
    }

    paint();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);
