const navTitle = document.querySelector('.nav-title')
const navAvatar = document.querySelector('.nav-avatar')

function sizeNavAvatar() {
  if (!navTitle || !navAvatar) return
  navAvatar.style.width = `${navTitle.getBoundingClientRect().width * 0.75}px`
}

if (navTitle && navAvatar) {
  sizeNavAvatar()
  window.addEventListener('resize', sizeNavAvatar)
  window.addEventListener('load', sizeNavAvatar)
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(sizeNavAvatar)
  }
}

if (document.getElementById('my-work-link')) {
  document.getElementById('my-work-link').addEventListener('click', () => {
    document.getElementById('my-work-section').scrollIntoView({behavior: "smooth"})
  })
}