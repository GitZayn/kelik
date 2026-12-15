# Coding snippets — HTML, CSS and JavaScript basics

Short, original examples written by the Kelik team for Kelik's
bundled knowledge. Each section is one small, complete idea.

## HTML page skeleton

Every HTML page starts with a doctype, a head (metadata) and a
body (visible content). The title in the head is what the browser
tab and search results show.

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>My page</title>
</head>
<body>
  <h1>Hello</h1>
  <p>Welcome to my page.</p>
</body>
</html>
```

## HTML link and image

A link uses an anchor tag with an href address. An image uses an
img tag with src (the file) and alt (text read aloud and shown if
the image fails to load). Always write alt text.

```html
<a href="https://example.com">Visit example</a>
<img src="photo.jpg" alt="Our team outside the shop">
```

## HTML button

A button that does something when clicked. type="button" stops it
submitting a form by accident; inside a form, type="submit" sends
the form.

```html
<button type="button" id="helloBtn">Say hello</button>
<script>
  document.getElementById("helloBtn").addEventListener("click", () => {
    alert("Hello!");
  });
</script>
```

## HTML form with inputs

A form collects input. Each input needs a label tied to it with
for/id, a name (the key sent to the server) and a type (text,
email, tel, password). required makes the browser check it is
filled before sending.

```html
<form action="/enquiry" method="post">
  <label for="name">Your name</label>
  <input id="name" name="name" type="text" required>
  <label for="email">Email</label>
  <input id="email" name="email" type="email" required>
  <label for="msg">Message</label>
  <textarea id="msg" name="message" rows="4"></textarea>
  <button type="submit">Send</button>
</form>
```

## HTML list and table

Use ul for a bulleted list, ol for a numbered list, li for each
item. Use table only for real tabular data, with th header cells.

```html
<ul>
  <li>First item</li>
  <li>Second item</li>
</ul>
```

## CSS basics: colour, font and spacing

CSS rules pick elements with a selector and set properties.
color is text colour, background is behind the element, font-size
sets text size, padding is space inside the box, margin is space
outside it.

```css
body {
  font-family: Arial, sans-serif;
  color: #172b4d;
  background: #f5f8fc;
  margin: 0;
}
.card {
  background: #ffffff;
  padding: 16px;
  border-radius: 12px;
}
```

## CSS centre a div with flexbox

To centre content horizontally and vertically, make the parent a
flex container and centre on both axes. justify-content works
along the row, align-items across it.

```css
.centre {
  display: flex;
  justify-content: center;
  align-items: center;
  min-height: 100vh;
}
```

## CSS flexbox row with gap

Flexbox lays items in a row (or column). gap adds even spacing
between items without margins. flex-wrap lets items move to the
next line on narrow screens.

```css
.row {
  display: flex;
  gap: 16px;
  flex-wrap: wrap;
}
.row > * { flex: 1 1 200px; }
```

## CSS grid columns

Grid makes columns and rows. repeat(auto-fit, minmax(220px, 1fr))
gives as many equal columns as fit, each at least 220px wide —
a responsive card layout with no media query.

```css
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 16px;
}
```

## CSS responsive design with a media query

A media query applies styles only when the screen matches a
condition, usually a maximum width for phones. Design the phone
layout first, then widen.

```css
.nav { display: flex; gap: 12px; }
@media (max-width: 640px) {
  .nav { flex-direction: column; }
  h1 { font-size: 28px; }
}
```

## CSS button hover and focus

:hover styles the mouse-over state; :focus-visible styles
keyboard focus. Always keep a visible focus style so keyboard
users can see where they are.

```css
button {
  background: #1677ff;
  color: #fff;
  border: 0;
  padding: 12px 20px;
  border-radius: 10px;
  cursor: pointer;
}
button:hover { background: #0f63d8; }
button:focus-visible { outline: 3px solid #7ee2b8; outline-offset: 2px; }
```

## JavaScript variables and functions

Use const for values that do not change and let for values that
do. A function groups steps; return sends a value back. Template
literals with backticks insert values into text.

```js
const name = "Zain";
let count = 0;
function greet(who) {
  return `Hello, ${who}!`;
}
console.log(greet(name));
```

## JavaScript if, loops and arrays

if/else chooses a branch. for...of walks an array. map builds a
new array from each item; filter keeps only matching items.

```js
const prices = [10, 25, 40];
let total = 0;
for (const p of prices) total += p;
const withTax = prices.map((p) => p * 1.2);
const big = prices.filter((p) => p > 20);
if (total > 50) console.log("Big order", total);
```

## JavaScript click handler and changing the page

querySelector finds an element; addEventListener runs code on an
event like click. textContent changes text safely (it cannot
inject HTML, unlike innerHTML with user text).

```js
const btn = document.querySelector("#helloBtn");
const out = document.querySelector("#out");
btn.addEventListener("click", () => {
  out.textContent = "Clicked!";
});
```

## JavaScript fetch data from an API

fetch asks a server for data and returns a promise. With
async/await the code reads top to bottom. Always handle errors:
check response.ok and wrap in try/catch.

```js
async function loadUsers() {
  try {
    const res = await fetch("https://example.com/api/users");
    if (!res.ok) throw new Error("Request failed: " + res.status);
    const users = await res.json();
    return users;
  } catch (err) {
    console.error(err);
    return [];
  }
}
```

## JavaScript form validation

Check values before sending: trim spaces, require fields, and
test email shape simply. Show the problem next to the field and
stop the submit with preventDefault when invalid.

```js
form.addEventListener("submit", (event) => {
  const email = form.email.value.trim();
  if (!email.includes("@")) {
    event.preventDefault();
    alert("Please enter a valid email address.");
  }
});
```
