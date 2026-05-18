(() => {
  const sidebar = document.querySelector(".admin-dashboard__sidebar");
  const menuButton = document.querySelector(".admin-dashboard__menu");

  if (!sidebar || !menuButton) {
    return;
  }

  const mobileQuery = window.matchMedia("(max-width: 980px)");
  const openClassName = "admin-dashboard-menu-open";

  if (!sidebar.id) {
    sidebar.id = "admin-sidebar";
  }

  menuButton.setAttribute("aria-controls", sidebar.id);

  function isOpen() {
    return document.body.classList.contains(openClassName);
  }

  function setMenuState(open) {
    const shouldOpen = mobileQuery.matches && open;
    document.body.classList.toggle(openClassName, shouldOpen);
    menuButton.setAttribute("aria-expanded", String(shouldOpen));
  }

  function closeMenu() {
    setMenuState(false);
  }

  menuButton.addEventListener("click", (event) => {
    if (!mobileQuery.matches) {
      return;
    }

    event.stopPropagation();
    setMenuState(!isOpen());
  });

  document.addEventListener("click", (event) => {
    if (!mobileQuery.matches || !isOpen()) {
      return;
    }

    const target = event.target;

    if (target instanceof Node && (sidebar.contains(target) || menuButton.contains(target))) {
      return;
    }

    closeMenu();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeMenu();
    }
  });

  sidebar.querySelectorAll("a, button").forEach((element) => {
    element.addEventListener("click", () => {
      if (mobileQuery.matches) {
        closeMenu();
      }
    });
  });

  function syncMenuState() {
    if (!mobileQuery.matches) {
      closeMenu();
      return;
    }

    menuButton.setAttribute("aria-expanded", String(isOpen()));
  }

  if (typeof mobileQuery.addEventListener === "function") {
    mobileQuery.addEventListener("change", syncMenuState);
  } else if (typeof mobileQuery.addListener === "function") {
    mobileQuery.addListener(syncMenuState);
  }

  syncMenuState();
})();
