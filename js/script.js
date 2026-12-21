const navbar = document.querySelector('.navbar')
const navTitle = document.querySelector('.nav-title')
const navAvatar = document.querySelector('.nav-avatar')

function updateNavLayout() {
  if (navTitle && navAvatar) {
    navAvatar.style.width = `${navTitle.getBoundingClientRect().width * 0.75}px`
  }
  if (navbar) {
    document.documentElement.style.setProperty(
      '--nav-height',
      `${navbar.getBoundingClientRect().height}px`
    )
  }
}

if (navbar) {
  updateNavLayout()
  window.addEventListener('resize', updateNavLayout)
  window.addEventListener('load', updateNavLayout)
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(updateNavLayout)
  }
}

if (document.getElementById('my-work-link')) {
  document.getElementById('my-work-link').addEventListener('click', () => {
    document.getElementById('my-work-section').scrollIntoView({behavior: "smooth"})
  })
}