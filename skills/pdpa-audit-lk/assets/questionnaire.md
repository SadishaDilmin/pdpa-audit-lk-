# Questionnaire

Questions for facts that code and documents cannot show. They come from the Act, so they are the same for every product. The duties are in [duties.md](../references/duties.md).

## How to use it

- Use Part A for step 4, Part B for step 6 and Part C only for step 8. Settle scope and role from Part A before testing duties.
- Questions about the technology are not listed here. Write them from the code and the official documentation, as [technology-review.md](../references/technology-review.md) describes, with IDs starting T. Ask them with Part B.
- Skip a question if evidence already answers it or its condition is not met. Do not skip one because the answer seems obvious.
- Ask in groups, as described below. Replace general words with the names of the actual apps, vendors and data found.
- Accept "don't know". It leads to Can't verify, not Gap.
- Ask for a document where one should exist. If none is provided, record the answer as unsupported by a document.
- Before the first question, tell the user not to paste secrets or customer data.
- Record the question ID, the question as asked, the answer and the date. Cite the ID as evidence.
- Record a question that stays unanswered or unsettled in `openQuestions`. Do not cite a question that got no answer as evidence.

## Ask in groups

A long list invites "I don't know any". Ask at most seven questions in a message, wait for the answers, then ask the next group. If you have already read the code, mix Parts A and B and the technical questions, in this order:

1. what decides whether the Act applies and the owner's role, whether serious exposures are live, and whether children or special categories are involved
2. the organisation: programme, breach plan, officer, vendor agreements, and transfer countries and instruments
3. how data is used, kept and deleted, and how requests and consent are handled
4. everything else

- Say at the start how many questions there are in all, and in how many groups. With each group, say which one it is.
- Put questions that yes, no or a name can answer first. Merge those that one answer would settle, and give each its ID.
- If the user cannot answer a group, record "don't know" for that group only, and ask the next one. Someone who does not know about breach plans may know where the database is.
- Offer once to stop early or to list the rest for a colleague. If the user asks to stop, do not ask the remaining questions. Record them in `openQuestions`, and do not record "don't know" for a question that was never asked.

## Part A: scope and role

| ID | Question | Ask when | Used for |
| --- | --- | --- | --- |
| A1 | Where is the product owner resident, or incorporated or established? | Always | s.2 |
| A2 | Is the product offered to people in Sri Lanka, or does it monitor their behaviour there? | Always | s.2 |
| A3 | Is the owner a Ministry, government department, Provincial Council or local authority? | Always | D20, D26 |
| A4 | For each processing activity, who decides why and how the data is used? Is any of it done on behalf of a client? | Always | Role, D22 |
| A5 | Does any partner help decide why and how the data is used? | Always | D21.2 |
| A6 | Can people under 16 use the product, or does it hold data about them? | Always | D5.1, D5.2 |
| A7 | Does the product support investigations of offences by law enforcement or a similar body? | Always | D5.4 |
| A8 | Does the product provide identity management or related services? | Always | s.34 |
| A9 | Is there a written document that describes the product: what it does, who uses it, how it works, what data it holds and which vendors it uses? Please provide it. | Always | Evidence, step 8 |

## Part B: duties

| ID | Question | Ask when | Used for |
| --- | --- | --- | --- |
| B1 | Which lawful basis is relied on for each purpose? For legitimate interests, what is the interest and how was it weighed against the person's interests? | Controller | D5.1, D6 |
| B2 | Which Schedule II condition is relied on for each special category? | Special categories or data about children | D5.2 |
| B3 | Can you produce the consent record for a given user, showing the purpose, wording and time? | Consent is relied on | D5.3 |
| B4 | Is any data reused for a purpose other than the one it was collected for, including testing or model training? | Controller | D6, D11.1 |
| B5 | What retention period applies to each category, including logs and backups, and what enforces it? | Controller | D9 |
| B6 | Who can access production data, and how is that access approved and removed? | Controller or processor | D10, D22 |
| B7 | Is any personal data obtained from someone other than the person? From where, and when are they told? | Controller | D11.2 |
| B8 | Is there a written data protection management programme? Who owns it, and when was it last reviewed? | Controller | D12 |
| B9 | How do people send a written request or complaint, who handles it, and how are deadlines, identity checks and refusals recorded? | Controller | D11.3, D12, D13, D14.1, D14.2, D15, D16, D17 |
| B10 | When someone asks for erasure or withdraws consent, what is done by hand in other apps, backups and vendor systems? | Controller | D14.1, D16 |
| B11 | Are any decisions about people made with no manual step, and can a person ask for a review? | Controller | D18 |
| B12 | Has the Authority decided any appeal or issued any directive involving the owner? What was done? | Always | D19, s.35 |
| B13 | Has a Data Protection Officer been designated? Are the contact details published and given to the Authority? | Always | D20 |
| B14 | For each vendor that handles personal data, is there a data processing agreement? Please provide it. | Controller | D21.1 |
| B15 | Do clients give written instructions, are staff bound to confidentiality, and what happens to the data when a service ends? | Processor | D22 |
| B16 | Is there a breach response plan? Who runs it, and has there been a breach? | Controller | D12, D23 |
| B17 | Has an impact assessment been done for the activities named, when, and has the processing changed since? | A section 24 activity was found or may exist | D24, D25 |
| B18 | Is any such activity carried out in relation to national security, public order or public health? | Same as B17 | D25 |
| B19 | For each overseas recipient, in which country is the data processed, and which instrument or exception is relied on? Please provide it. | Data leaves Sri Lanka, or the country is unknown | D26 |
| B20 | Does the board or equivalent authority receive an annual report on overseas transfers? | Data goes overseas for further processing to a recipient to whom the Act may not apply | D26 |
| B21 | Which promotional messages are sent, with which tools, and how are consent and opt-outs recorded across them? | Promotional messages are or may be sent | D27 |
| B22 | Is each app live with real users? For each exposure found, is the live system affected? Do not send keys or data. | A serious exposure was found | D10, D23 |

## Part C: product document

Ask these only after the user has said yes to a product document. Skip any that an earlier answer, document or the code already settles.

| ID | Question | Fills |
| --- | --- | --- |
| C1 | In two or three sentences, what does the product do, and what problem does it solve? | `overview` |
| C2 | What stage is it at, how does it make money, and which countries does it serve? | `product` |
| C3 | Who uses it, and what does each group do with it? Include your own staff. | `users` |
| C4 | What are the main processes from start to finish, including any steps done outside the apps? | `processes` |
| C5 | Which vendors do you use outside the code, such as payments, accounting, support or marketing? | `vendors` |
| C6 | Which role is responsible for the product, security, data requests, breaches and vendor agreements? Give roles, not names. | `responsibilities` |
| C7 | Which shared address or role should people contact for support? | `product.supportContact` |
| C8 | Is anything planned or undecided that a reader should know? | `openPoints` |
