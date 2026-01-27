/* Apply saved theme synchronously before first paint to prevent flash */
(function () {
  var theme = localStorage.getItem("tabula-theme") || "system";
  if (theme === "light" || theme === "dark") {
    document.documentElement.setAttribute("data-theme", theme);
  }
})();
