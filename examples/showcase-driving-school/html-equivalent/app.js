// PassFirst Driving School — hand-written equivalent script
document.addEventListener("DOMContentLoaded", function () {
  // Mobile navigation toggle
  var toggle = document.querySelector(".nav-toggle");
  var nav = document.querySelector(".main-nav");
  if (toggle && nav) {
    toggle.addEventListener("click", function () {
      var open = nav.classList.toggle("open");
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
    });
  }

  // Current year in the footer
  var yearEl = document.getElementById("year");
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());

  // Enquiry form validation
  var form = document.querySelector("form.enquiry");
  if (!form) return;
  form.addEventListener("submit", function (event) {
    event.preventDefault();
    var valid = true;
    form.querySelectorAll("input[required]").forEach(function (input) {
      var error = form.querySelector('[data-error-for="' + input.id + '"]');
      var ok = input.value.trim() !== "";
      if (ok && input.type === "email") {
        ok = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.value.trim());
      }
      input.classList.toggle("invalid", !ok);
      if (error) error.textContent = ok ? "" : "Please complete this field.";
      if (!ok) valid = false;
    });
    if (!valid) return;
    var thanks = document.createElement("p");
    thanks.className = "thanks";
    thanks.textContent = "Thank you! Your enquiry has been received. We will reply within one working day.";
    form.replaceWith(thanks);
  });
});
