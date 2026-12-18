document.getElementById('send').addEventListener('click', function () {
  var form = document.getElementById('contact-form');
  if (!form.reportValidity()) return;
  form.querySelectorAll('label, #send').forEach(function (el) { el.hidden = true; });
  document.getElementById('thanks').hidden = false;
});
