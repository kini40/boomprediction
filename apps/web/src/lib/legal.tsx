import Link from 'next/link';
import type { ReactNode } from 'react';
import { CONTACT, OPERATOR, SITE } from './site';

/** Text of the About, Disclaimer, Terms and Privacy pages. Plain starting texts: have a lawyer review them before relying on them. */
const contact = CONTACT.email ? (
  <> at <a href={`mailto:${CONTACT.email}`} className="text-dark-primary hover:underline">{CONTACT.email}</a></>
) : <> through the site’s support channels</>;

const operatorName = OPERATOR.name || `the operator of ${SITE.name}`;
const Ext = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className="text-dark-primary hover:underline">{children}</a>
);
const Operator = () => OPERATOR.name ? (
  <p>
    <strong>{OPERATOR.name}</strong>
    {OPERATOR.registration && <><br />Registration number: {OPERATOR.registration}</>}
    {OPERATOR.address && <><br />{OPERATOR.address}</>}
  </p>
) : null;

const H = ({ children }: { children: ReactNode }) => <h2 className="font-headline text-title-md text-dark-on-surface mt-gutter-md">{children}</h2>;
const UL = ({ children }: { children: ReactNode }) => <ul className="list-disc pl-6 flex flex-col gap-gutter-xs">{children}</ul>;

/** `updated` is the day the page's text last changed (it becomes the page's lastmod in the sitemap): change it with the text. */
export const LEGAL: Record<string, { updated: string; title: string; description: string; body: ReactNode }> = {
  about: {
    updated: '2026-12-11',
    title: `About ${SITE.name}`,
    description: `${SITE.name} publishes accurate football predictions from a Poisson and Dixon-Coles goals model, with confidence ratings and a public track record.`,
    body: (
      <>
        <p>{SITE.name} is a football prediction and statistics site. Every day it publishes predictions for matches around the world, each with a suggested betting market, a confidence rating and a comparison with bookmaker prices.</p>
        <H>How the predictions are made</H>
        <p>Each prediction comes from one statistical model, applied to every match the same way. It measures how many goals each team scores and concedes in its own league, gives recent matches more weight, and turns the result into a grid of likely scorelines using a Poisson model with a Dixon-Coles adjustment. Every market is read from that grid. After each day’s matches finish, the model is retrained on the new results.</p>
        <H>What we do not do</H>
        <UL>
          <li>We do not take bets, hold money or run a betting service.</li>
          <li>We do not promise winnings. Every prediction is an estimate, and the confidence rating shows how strong the model thinks it is.</li>
          <li>We do not hide results. Settled tips are kept in the <Link href="/history" className="text-dark-primary hover:underline">track record</Link>, wins and losses alike.</li>
        </UL>
        <H>Contact</H>
        <p>Questions or feedback? Reach us{contact}.</p>
      </>
    ),
  },
  disclaimer: {
    updated: '2026-12-11',
    title: 'Disclaimer',
    description: `Important information about ${SITE.name} predictions: they are statistical estimates, not guaranteed outcomes, and betting involves risk.`,
    body: (
      <>
        <p>The predictions, tips, probabilities, odds comparisons and analysis on {SITE.name} are statistical estimates produced by a computer model. They are provided for information and entertainment only.</p>
        <UL>
          <li><strong>No guarantee.</strong> Football is uncertain. A high confidence rating means the model rates the outcome as more likely, never that it will happen.</li>
          <li><strong>Not financial advice.</strong> Nothing here is advice to place a bet. You decide whether to bet and how much, and you are responsible for the result.</li>
          <li><strong>Betting is risky.</strong> Never stake more than you can afford to lose. Betting is for people aged 18 or over, and it is not legal in every country; check the rules where you live.</li>
          <li><strong>Data.</strong> Fixtures, results, statistics and bookmaker prices come from third-party providers and may be late, incomplete or wrong. Check prices with the bookmaker before you bet.</li>
          <li><strong>Past results.</strong> How the model has done in the past does not predict how it will do in the future.</li>
        </UL>
        <p>If gambling is causing you or someone you know problems, stop and contact a local gambling support service.</p>
      </>
    ),
  },
  terms: {
    updated: '2026-12-14',
    title: 'Terms & Conditions',
    description: `The terms for using ${SITE.name}: eligibility, accounts, subscriptions, acceptable use and limits of liability.`,
    body: (
      <>
        <p>By creating an account or using {SITE.name} you agree to these terms. If you do not agree, please do not use the site.</p>
        <H>Who can use the site</H>
        <p>You must be 18 or over, and you must be allowed to read betting-related content where you live.</p>
        <H>Your account</H>
        <p>Keep your sign-in details private. You are responsible for what happens under your account. Tell us if you think someone else has used it.</p>
        <H>Subscriptions</H>
        <p>{SITE.name} Pro is an optional paid plan. Prices and what each plan includes are shown on the Plans page before you subscribe, and you can cancel at any time; access continues until the end of the period already paid for. A card plan renews automatically until you cancel it; a bank transfer pays for one period and does not renew.</p>
        <H>Acceptable use</H>
        <UL>
          <li>Do not copy the site’s predictions in bulk, scrape it, or resell its content.</li>
          <li>Do not try to break, overload or gain access to parts of the service that are not yours.</li>
          <li>Do not use the AI assistant to produce unlawful or abusive content.</li>
        </UL>
        <H>Predictions and liability</H>
        <p>Predictions are estimates and carry no guarantee (see the <Link href="/disclaimer" className="text-dark-primary hover:underline">Disclaimer</Link>). To the extent the law allows, {SITE.name} is not liable for any loss from using the site or acting on its predictions. The service is provided as it is, and it may change or be interrupted.</p>
        <H>Changes and contact</H>
        <p>We may update these terms; using the site after a change means you accept it. Questions? Reach us{contact}.</p>
      </>
    ),
  },
  privacy: {
    updated: '2026-12-16',
    title: 'Privacy Policy',
    description: `What personal data ${SITE.name} collects, why, who it is shared with and how to ask for it to be deleted.`,
    body: (
      <>
        <p>This policy explains what {SITE.name} collects when you use the site and what we do with it.</p>
        <H>Who is responsible</H>
        <p>The data controller for your personal data is {operatorName}.</p>
        <Operator />
        <H>What we collect</H>
        <UL>
          <li><strong>Account details:</strong> your name, email address and a scrambled (hashed) version of your password.</li>
          <li><strong>Sign-in records:</strong> one-time sign-in codes sent to your email, and the device information sent with your sign-in (browser type), so you can stay signed in.</li>
          <li><strong>Your activity:</strong> items you save, your notification setting, your subscription status and payment references, and your conversations with the AI assistant.</li>
        </UL>
        <H>How we use it</H>
        <p>To run your account, show your saved items, provide the AI assistant and Pro features, keep the service secure and answer your messages. We do not sell your personal data.</p>
        <H>Who else handles it</H>
        <UL>
          <li>Questions you type into the AI assistant are processed by an AI provider so that it can reply.</li>
          <li>Emails (such as sign-in codes) go through an email delivery service.</li>
          <li>Card payments for Pro are taken on Paystack’s own page. Paystack receives your email address and card details; we never see or store your card number.</li>
          <li>Fixture and bookmaker data come from third-party sports data providers; none of your personal data is sent to them.</li>
          <li>Meta (Facebook) receives visit data through the Meta Pixel, as described under cookies below.</li>
          <li>If you accept analytics cookies, Google Analytics (Google) receives your visit data as described under cookies below.</li>
        </UL>
        <H>Cookies and similar storage</H>
        <p>The site stores only what it needs to work: your sign-in session is kept in your browser’s local storage so you stay signed in. We use the Meta Pixel, from Meta (Facebook), to measure our advertising. It loads as you use the site, without waiting for a choice in the cookie banner, and sets cookies (such as _fbp). Meta receives your IP address, device and browser details, the addresses of the pages you view, and the fact that an account was created, a Pro checkout was started or a payment was made (with its amount). Our code does not send Meta your name, email address or phone number. You can block it with your browser’s cookie settings or an ad blocker, and control how Meta uses the data in your Facebook ad preferences. With your consent we also use Google Analytics, which sets cookies (such as _ga) on this site to count visits and show which pages are useful; it receives your IP address, device and browser details and the pages you view. It is off until you choose Accept in the banner, and nothing is sent to Google if you decline. You can change your choice at any time with “Cookie settings” in the page footer, which also removes the Google Analytics cookies when you decline.</p>
        <H>How long we keep it</H>
        <p>Account data is kept while your account exists. Expired sign-in codes and sessions are deleted automatically a week after they expire.</p>
        <H>Your choices</H>
        <p>You can ask to see, correct or delete your data, or close your account, by contacting us{contact}.</p>
      </>
    ),
  },
  'responsible-gambling': {
    updated: '2026-12-11',
    title: 'Responsible Gambling',
    description: 'Age limits, how to keep betting under control, and where to get free, confidential help for gambling problems.',
    body: (
      <>
        <p><strong>18+ only.</strong> You must be at least 18, or the legal gambling age where you live if it is higher (21 in some places), to use betting information on {SITE.name}. This site is not for children or anyone under that age.</p>
        <H>What {SITE.name} is, and is not</H>
        <UL>
          <li>{SITE.name} publishes statistical football predictions. It is not a bookmaker: it does not take bets, hold money or run any gambling service.</li>
          <li>A prediction is an estimate from a model. It is never a guarantee, and even a high-confidence pick loses often. Never treat a tip as a way to make money.</li>
          <li>Betting is only legal with licensed operators in some countries. Check the law where you live before you bet.</li>
        </UL>
        <H>Keep gambling under control</H>
        <UL>
          <li>Only stake money you can afford to lose, never money for rent, food, bills or debts.</li>
          <li>Decide your limit for time and money before you start, and use the deposit and time limits your operator offers.</li>
          <li>Never chase losses, and never gamble to solve money problems or when you are upset, tired or drinking.</li>
          <li>Take regular breaks, and keep a record of what you spend.</li>
        </UL>
        <H>Signs that gambling may be a problem</H>
        <UL>
          <li>Betting more than you planned, or more often than you planned.</li>
          <li>Borrowing, selling things or hiding bets to keep gambling.</li>
          <li>Feeling anxious, guilty or irritable when you try to stop.</li>
          <li>Gambling affecting your work, studies, health or relationships.</li>
        </UL>
        <H>Get free, confidential help</H>
        <UL>
          <li><Ext href="https://www.gamblingtherapy.org">Gambling Therapy</Ext>: free online advice and support for people in any country.</li>
          <li><Ext href="https://www.begambleaware.org">BeGambleAware</Ext> and <Ext href="https://www.gamcare.org.uk">GamCare</Ext> (United Kingdom): support and a free helpline, 0808 8020 133.</li>
          <li><Ext href="https://www.ncpgambling.org">National Council on Problem Gambling</Ext> (United States): call or text 1-800-GAMBLER.</li>
          <li><Ext href="https://www.gamblersanonymous.org">Gamblers Anonymous</Ext>: peer support meetings in many countries.</li>
          <li><Ext href="https://www.gamstop.co.uk">GamStop</Ext> (United Kingdom) and <Ext href="https://betblocker.org">BetBlocker</Ext> (worldwide) let you block yourself from gambling sites.</li>
        </UL>
        <p>If you are in another country, search for your national gambling helpline, or ask a licensed operator about self-exclusion. If you are in immediate danger, contact your local emergency number.</p>
      </>
    ),
  },
  advertise: {
    updated: '2026-12-19',
    title: 'Advertise With Us',
    description: `Advertise on ${SITE.name}: clearly labelled sponsored articles and placements for licensed betting operators and football brands, kept apart from our predictions.`,
    body: (
      <>
        <p>
          {SITE.name} publishes statistical football predictions with a public track record, so our readers are people looking up tips for
          upcoming matches. We accept a small number of advertisers, and every paid placement is labelled as one.
        </p>
        <H>What we offer</H>
        <UL>
          <li><strong>Sponsored article.</strong> A post on our <Link href="/blog" className="text-dark-primary hover:underline">blog</Link>, written by us or supplied by you and reviewed by us, with the advertiser named at the top.</li>
          <li><strong>Other placements, by arrangement.</strong> Tell us what you have in mind and we will say whether it fits the site.</li>
        </UL>
        <p>We do not publish traffic numbers or prices on this page. Ask and we will send our current visitor figures, the countries they come from, and a quote.</p>
        <H>How paid content is labelled</H>
        <UL>
          <li>Every sponsored post carries a “Sponsored” tag wherever it appears in a list, and a notice above its text that names the advertiser.</li>
          <li>Links to outside sites in a sponsored post are marked rel=“sponsored”, so search engines know they are paid.</li>
          <li>Sponsored content never appears among the predictions, and it never changes a prediction, a confidence rating or the <Link href="/history" className="text-dark-primary hover:underline">track record</Link>. Tips are not for sale.</li>
        </UL>
        <H>Who can advertise</H>
        <UL>
          <li>Betting operators that hold a licence in every country where their advert would be shown. We ask for the licence and the regulator, and we check them.</li>
          <li>Football and sports brands, and tools or services our readers would reasonably want.</li>
          <li>Adverts must be for people aged 18 or over and must carry responsible-gambling messaging. No promises of guaranteed wins, “sure” bets or “risk-free” offers, and nothing aimed at children.</li>
          <li>We can refuse or remove any advert, at any time, for any reason.</li>
        </UL>
        <H>What to send us</H>
        <UL>
          <li>Your company and brand, and a website we can look at.</li>
          <li>Your licence number, the regulator, and the countries you want to reach.</li>
          <li>What you would like to run (a sponsored article, or another idea) and any dates.</li>
          <li>Your budget, and the name and address we should reply to.</li>
        </UL>
        <H>Get in touch</H>
        {CONTACT.email
          ? <p>Email <a href={`mailto:${CONTACT.email}?subject=Advertising%20enquiry`} className="text-dark-primary hover:underline">{CONTACT.email}</a> with the details above.</p>
          : <p>Send us the details above through the channels on our <Link href="/contact" className="text-dark-primary hover:underline">Contact page</Link>.</p>}
        {OPERATOR.name && <Operator />}
      </>
    ),
  },
  contact: {
    updated: '2026-12-16',
    title: 'Contact Us',
    description: `How to reach the team behind ${SITE.name}, and who operates the site.`,
    body: (
      <>
        <p>Questions about a prediction, your account, your data or a problem on the site? Get in touch{contact}.</p>
        {(CONTACT.email || CONTACT.facebook || CONTACT.telegram || CONTACT.whatsapp || CONTACT.x) && (
          <UL>
            {CONTACT.email && <li>Email: <a href={`mailto:${CONTACT.email}`} className="text-dark-primary hover:underline">{CONTACT.email}</a></li>}
            {CONTACT.facebook && <li><Ext href={CONTACT.facebook}>Facebook</Ext></li>}
            {CONTACT.whatsapp && <li><Ext href={CONTACT.whatsapp}>WhatsApp</Ext></li>}
            {CONTACT.telegram && <li><Ext href={CONTACT.telegram}>Telegram</Ext></li>}
            {CONTACT.x && <li><Ext href={CONTACT.x}>X</Ext></li>}
          </UL>
        )}
        {OPERATOR.name && (<><H>Who operates {SITE.name}</H><Operator /></>)}
        <p>{SITE.name} is a football statistics and predictions site. It does not accept bets, so we cannot help with a bet placed with a bookmaker: contact that bookmaker or its regulator.</p>
      </>
    ),
  },
};
