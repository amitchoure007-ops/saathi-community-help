const defaultPosts = [
  {
    id: 1,
    name: "Meera Joshi",
    handle: "@meeraj",
    initials: "MJ",
    avatarClass: "avatar-rs",
    time: "12 min",
    title: "How do I manage anxiety before an important presentation?",
    body: "I have a big presentation tomorrow and my heart starts racing whenever I think about it. Any practical tips that have worked for you?",
    topic: "Health",
    likes: 38,
    answers: 12,
    liked: false,
    saved: false,
  },
  {
    id: 2,
    name: "Rahul Sen",
    handle: "@rahuls",
    initials: "RS",
    avatarClass: "avatar-am",
    time: "35 min",
    title: "Building a healthy morning routine without waking up very early",
    body: "I start work at 10 AM and keep postponing exercise. Has anyone created a routine that feels sustainable rather than perfect?",
    topic: "Wellness",
    likes: 24,
    answers: 8,
    liked: false,
    saved: false,
  },
  {
    id: 3,
    name: "Priya Nair",
    handle: "@priyanair",
    initials: "PN",
    avatarClass: "avatar-c",
    time: "1 hr",
    title: "What can I do when my family does not understand my career choice?",
    body: "I recently changed careers and family members keep comparing me with others. I want to explain calmly, but the conversation becomes stressful.",
    topic: "Family",
    likes: 51,
    answers: 19,
    liked: true,
    saved: false,
  },
];

const storedPosts = JSON.parse(localStorage.getItem("saathiPosts") || "null");
let posts = storedPosts || defaultPosts;
let currentSort = "popular";

const postsContainer = document.getElementById("postsContainer");
const modal = document.getElementById("postModal");
const postForm = document.getElementById("postForm");
const searchInput = document.getElementById("searchInput");

function savePosts() {
  localStorage.setItem("saathiPosts", JSON.stringify(posts));
}

function escapeHtml(value) {
  const div = document.createElement("div");
  div.textContent = value;
  return div.innerHTML;
}

function getVisiblePosts() {
  const query = searchInput.value.trim().toLowerCase();
  let visible = posts.filter((post) =>
    `${post.title} ${post.body} ${post.topic} ${post.name}`.toLowerCase().includes(query)
  );

  if (currentSort === "popular") visible = [...visible].sort((a, b) => b.likes - a.likes);
  if (currentSort === "unanswered") visible = visible.filter((post) => post.answers === 0);
  return visible;
}

function renderPosts() {
  const visible = getVisiblePosts();
  postsContainer.innerHTML = visible.length
    ? visible.map((post) => `
      <article class="post" data-id="${post.id}">
        <div class="avatar ${post.avatarClass || "avatar-me"}">${escapeHtml(post.initials)}</div>
        <div>
          <div class="post-author">
            <strong>${escapeHtml(post.name)}</strong>
            <span>${escapeHtml(post.handle)}</span>
            <span class="post-meta">• ${escapeHtml(post.time)}</span>
          </div>
          <h3>${escapeHtml(post.title)}</h3>
          <p class="post-body">${escapeHtml(post.body)}</p>
          <span class="topic-pill">${escapeHtml(post.topic)}</span>
          <div class="post-actions">
            <button class="post-action like-button ${post.liked ? "liked" : ""}" data-action="like">
              ♡ <span>${post.likes}</span>
            </button>
            <button class="post-action" data-action="answer">◯ <span>${post.answers} answers</span></button>
            <button class="post-action save-button ${post.saved ? "saved" : ""}" data-action="save">☆ <span>${post.saved ? "Saved" : "Save"}</span></button>
          </div>
        </div>
      </article>
    `).join("")
    : `<div class="empty-state"><strong>No discussions found</strong><p>Try another search or start a new problem.</p></div>`;
}

function openModal() {
  modal.classList.add("open");
  modal.setAttribute("aria-hidden", "false");
  document.getElementById("postTitle").focus();
}

function closeModal() {
  modal.classList.remove("open");
  modal.setAttribute("aria-hidden", "true");
  postForm.reset();
}

document.getElementById("openPostModal").addEventListener("click", openModal);
document.getElementById("composerButton").addEventListener("click", openModal);
document.getElementById("closePostModal").addEventListener("click", closeModal);
document.getElementById("cancelPost").addEventListener("click", closeModal);
modal.addEventListener("click", (event) => {
  if (event.target === modal) closeModal();
});

postForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const title = document.getElementById("postTitle").value.trim();
  const body = document.getElementById("postBody").value.trim();
  const topic = document.getElementById("postTopic").value;
  if (!title || !body) return;

  posts.unshift({
    id: Date.now(),
    name: "Anita Kapoor",
    handle: "@anitak",
    initials: "AK",
    avatarClass: "avatar-me",
    time: "Just now",
    title,
    body,
    topic,
    likes: 0,
    answers: 0,
    liked: false,
    saved: false,
  });
  savePosts();
  closeModal();
  renderPosts();
});

postsContainer.addEventListener("click", (event) => {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const postElement = button.closest(".post");
  const post = posts.find((item) => item.id === Number(postElement.dataset.id));
  if (!post) return;

  if (button.dataset.action === "like") {
    post.liked = !post.liked;
    post.likes += post.liked ? 1 : -1;
  }
  if (button.dataset.action === "save") post.saved = !post.saved;
  if (button.dataset.action === "answer") {
    post.answers += 1;
  }
  savePosts();
  renderPosts();
});

document.querySelectorAll(".feed-tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".feed-tab").forEach((item) => item.classList.remove("active"));
    tab.classList.add("active");
    currentSort = tab.dataset.sort;
    renderPosts();
  });
});

searchInput.addEventListener("input", renderPosts);

renderPosts();
