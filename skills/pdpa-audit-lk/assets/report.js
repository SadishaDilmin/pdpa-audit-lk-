const duties = [...document.querySelectorAll('.duty')];
const groups = [...document.querySelectorAll('.group')];
const filters = [...document.querySelectorAll('[data-filter]')];
const toggle = document.querySelector('.toggle');
document.querySelector('.tools').hidden = false;

const isShown = (duty) => !duty.hidden;

function updateToggle() {
  toggle.textContent = duties.filter(isShown).every((duty) => duty.open) ? 'Close all' : 'Open all';
}

function show(result) {
  for (const duty of duties) duty.hidden = result !== 'all' && duty.dataset.result !== result;
  for (const group of groups) group.hidden = ![...group.querySelectorAll('.duty')].some(isShown);
  for (const button of filters) button.setAttribute('aria-pressed', String(button.dataset.filter === result));
  updateToggle();
}

function openTarget() {
  const duty = document.getElementById(location.hash.slice(1));
  if (!duty?.classList.contains('duty')) return;
  if (duty.hidden) show('all');
  duty.open = true;
  duty.scrollIntoView();
}

for (const button of filters) button.addEventListener('click', () => show(button.dataset.filter));
for (const link of document.querySelectorAll('[data-show]')) {
  const hasResults = filters.some((button) => button.dataset.filter === link.dataset.show);
  link.addEventListener('click', () => show(hasResults ? link.dataset.show : 'all'));
}
for (const duty of duties) duty.addEventListener('toggle', updateToggle);
toggle.addEventListener('click', () => {
  const open = toggle.textContent === 'Open all';
  for (const duty of duties.filter(isShown)) duty.open = open;
});
// Clicking a link to the address already shown does not change the hash.
document.addEventListener('click', (event) => {
  const link = event.target.closest('a[href^="#duty-"]');
  if (link && link.hash === location.hash) openTarget();
});
window.addEventListener('hashchange', openTarget);
openTarget();

// Paper has nothing to click, so every duty is printed open.
let before = [];
window.addEventListener('beforeprint', () => {
  before = duties.map((duty) => [duty, duty.open]);
  show('all');
  for (const duty of duties) duty.open = true;
});
window.addEventListener('afterprint', () => {
  for (const [duty, open] of before) duty.open = open;
});

// Marks the section being read in the side menu.
const links = [...document.querySelectorAll('nav a')];
const sections = links.map((link) => document.getElementById(link.hash.slice(1)));
function markSection() {
  const atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
  const current = atEnd ? sections.length - 1 : sections.findLastIndex((item) => item.getBoundingClientRect().top < 160);
  links.forEach((link, index) => {
    if (index === current) link.setAttribute('aria-current', 'true');
    else link.removeAttribute('aria-current');
  });
}
window.addEventListener('scroll', markSection, { passive: true });
markSection();
