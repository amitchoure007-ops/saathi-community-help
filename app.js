const defaultPosts = [
  {
    id: 1,
    name: "Meera Joshi",
    handle: "@meeraj",
    initials: "MJ",
    avatarClass: "avatar-rs",
    time: "12 min",
    title: "How do I prepare confidently for my first interview?",
    body: "I have a campus interview next week. I know the basics, but I get nervous and lose track of answers. What is one practical routine you would recommend?",
    topic: "Career",
    likes: 38,
    comments: [{ name: "Riya Sharma", text: "Try a mock interview and prepare three strong examples from your experience." }],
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
    title: "A study plan that helped me stay consistent",
    body: "I split my syllabus into 45-minute focus blocks and review the previous topic for 10 minutes before starting. Sharing it here because consistency matters more than a perfect timetable.",
    topic: "Study",
    likes: 24,
    comments: [],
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
    title: "When family does not understand your career choice",
    body: "I changed careers and family members keep comparing me with others. I am learning to explain my goals calmly and show progress through small, real results.",
    topic: "Family",
    likes: 51,
    comments: [
      { name: "Arjun Mehta", text: "Clear boundaries and visible progress can help the conversation become less stressful." },
    ],
    liked: true,
    saved: true,
  },
];

const people = [
  { name: "Riya Sharma", handle: "@riyasharma", initials: "RS", className: "helper-a", role: "Career Mentor", mutual: true },
  { name: "Arjun Mehta", handle: "@arjunm", initials: "AM", className: "helper-b", role: "Study Coach", mutual: false },
  { name: "Priya Nair", handle: "@priyanair", initials: "PN", className: "helper-c", role: "Wellness Guide", mutual: true },
  { name: "Vikram Kumar", handle: "@vikramk", initials: "VK", className: "helper-d", role: "Career Counsellor", mutual: false },
];

const communityInfo = {
  Career: ["About Career & Skills", "Learn, grow, and build a meaningful career with practical support.", "24.8K", "1.2K"],
  Study: ["About Study", "Share study plans, solve doubts, and build healthier learning habits.", "18.3K", "860"],
  Health: ["About Health & Wellness", "A safe space for practical wellbeing tips and supportive conversations.", "31.1K", "2.4K"],
  Family: ["About Family", "Discuss relationships, responsibilities, and everyday family challenges.", "12.6K", "640"],
};

function readStorage(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

let posts = readStorage("saathiPosts", defaultPosts);
let following = readStorage("saathiFollowing", []);
let currentSort = "popular";
let currentTopic = "Career";
let currentView = "home";
let activeCommentPostId = null;
let chatHistory = readStorage("saathiChat", [
  { role: "assistant", text: "Namaste! Main Saathi AI hoon. Aap study, career, health, ya kisi bhi everyday problem ke baare me pooch sakte hain." },
]);

const postsContainer = document.getElementById("postsContainer");
const modal = document.getElementById("postModal");
const postForm = document.getElementById("postForm");
const searchInput = document.getElementById("searchInput");
const commentsModal = document.getElementById("commentsModal");
const themeMenu = document.getElementById("themeMenu");

function savePosts() {
  localStorage.setItem("saathiPosts", JSON.stringify(posts));
}

function escapeHtml(value) {
  const div = document.createElement("div");
  div.textContent = String(value ?? "");
  return div.innerHTML;
}

function showToast(message) {
  const toast = document.getElementById("toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("show"), 2200);
}

function getVisiblePosts() {
  const query = searchInput.value.trim().toLowerCase();
  let visible = posts.filter((post) => {
    const matchesSearch = `${post.title} ${post.body} ${post.topic} ${post.name} ${post.handle}`.toLowerCase().includes(query);
    const matchesTopic = currentView === "explore" || currentView === "saved" || query || post.topic === currentTopic;
    return matchesSearch && matchesTopic;
  });

  if (currentView === "saved") visible = visible.filter((post) => post.saved);
  if (currentSort === "popular") visible = [...visible].sort((a, b) => b.likes - a.likes);
  if (currentSort === "unanswered") visible = visible.filter((post) => post.comments.length === 0);
  return visible;
}

function renderPosts() {
  const visible = getVisiblePosts();
  postsContainer.innerHTML = visible.length
    ? visible.map((post) => {
        const commentCount = post.comments.length;
        const postAuthor = people.find((person) => person.handle === post.handle);
        const followLabel = following.includes(post.handle)
          ? "Following"
          : postAuthor?.mutual
            ? "Follow back"
            : "Follow";
        return `
          <article class="post" data-id="${post.id}">
            <div class="post-head">
              <div class="avatar ${escapeHtml(post.avatarClass || "avatar-me")}">${escapeHtml(post.initials)}</div>
              <div class="post-author">
                <div><strong>${escapeHtml(post.name)}</strong><span>${escapeHtml(post.handle)}</span></div>
                <small>${escapeHtml(post.time)}</small>
              </div>
              ${post.handle === "@anitak" ? "" : `<button class="follow-button ${following.includes(post.handle) ? "following" : ""}" data-action="follow" data-follow="${escapeHtml(post.handle)}">${followLabel}</button>`}
            </div>
            <div class="post-copy">
              <h3>${escapeHtml(post.title)}</h3>
              <p class="post-body">${escapeHtml(post.body)}</p>
              ${post.image ? `<img class="post-image" src="${escapeHtml(post.image)}" alt="${escapeHtml(post.title)}" loading="lazy" />` : ""}
              <span class="topic-pill">${escapeHtml(post.topic)}</span>
            </div>
            <div class="post-actions">
              <button class="post-action like-button ${post.liked ? "liked" : ""}" data-action="like" aria-label="Like post">
                <span class="action-icon">${post.liked ? "♥" : "♡"}</span><span>${post.likes}</span>
              </button>
              <button class="post-action" data-action="comment" aria-label="Comment on post">
                <span class="action-icon">◯</span><span>${commentCount}</span>
              </button>
              <button class="post-action share-button" data-action="share" aria-label="Share post">
                <span class="action-icon">↗</span><span>Share</span>
              </button>
              <button class="post-action save-button ${post.saved ? "saved" : ""}" data-action="save" aria-label="Save post">
                <span class="action-icon">${post.saved ? "★" : "☆"}</span><span>${post.saved ? "Saved" : "Save"}</span>
              </button>
            </div>
          </article>
        `;
      }).join("")
    : `<div class="empty-state"><strong>No posts found</strong><p>Try another topic or create the first post.</p></div>`;
}

function openModal(modalElement) {
  modalElement.classList.add("open");
  modalElement.setAttribute("aria-hidden", "false");
}

function closeModal(modalElement) {
  modalElement.classList.remove("open");
  modalElement.setAttribute("aria-hidden", "true");
}

document.getElementById("openPostModal").addEventListener("click", () => openModal(modal));
document.getElementById("composerButton").addEventListener("click", () => openModal(modal));
document.getElementById("composerImage").addEventListener("click", () => openModal(modal));
document.getElementById("closePostModal").addEventListener("click", () => closeModal(modal));
document.getElementById("cancelPost").addEventListener("click", () => closeModal(modal));
modal.addEventListener("click", (event) => {
  if (event.target === modal) closeModal(modal);
});

postForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const title = document.getElementById("postTitle").value.trim();
  const body = document.getElementById("postBody").value.trim();
  const topic = document.getElementById("postTopic").value;
  const image = document.getElementById("postImage").value.trim();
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
    image,
    likes: 0,
    comments: [],
    liked: false,
    saved: false,
  });
  savePosts();
  postForm.reset();
  closeModal(modal);
  currentView = "home";
  currentTopic = topic;
  switchView("home");
  showToast("Your post was published");
});

postsContainer.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const postElement = button.closest(".post");
  if (!postElement) return;
  const post = posts.find((item) => item.id === Number(postElement.dataset.id));

  if (button.dataset.action === "follow") {
    const handle = button.dataset.follow;
    following = following.includes(handle)
      ? following.filter((item) => item !== handle)
      : [...following, handle];
    localStorage.setItem("saathiFollowing", JSON.stringify(following));
    renderPosts();
    renderSuggestedPeople();
    showToast(following.includes(handle) ? "You followed this person" : "You unfollowed this person");
  }

  if (!post) return;
  if (button.dataset.action === "like") {
    post.liked = !post.liked;
    post.likes += post.liked ? 1 : -1;
  }
  if (button.dataset.action === "save") {
    post.saved = !post.saved;
    showToast(post.saved ? "Post saved" : "Post removed from saved");
  }
  if (button.dataset.action === "comment") openComments(post);
  if (button.dataset.action === "share") {
    const shareData = { title: post.title, text: post.body, url: window.location.href };
    if (navigator.share) {
      try { await navigator.share(shareData); } catch {}
    } else if (navigator.clipboard) {
      await navigator.clipboard.writeText(`${post.title}\n${post.body}\n${window.location.href}`);
      showToast("Post link copied");
    } else {
      showToast("Sharing link ready");
    }
  }
  savePosts();
  renderPosts();
});

function openComments(post) {
  activeCommentPostId = post.id;
  renderComments(post);
  openModal(commentsModal);
  document.getElementById("commentInput").focus();
}

function renderComments(post) {
  document.getElementById("commentsList").innerHTML = post.comments.length
    ? post.comments.map((comment) => `
        <div class="comment">
          <div class="avatar avatar-me">${escapeHtml(comment.name.split(" ").map((word) => word[0]).join("").slice(0, 2))}</div>
          <div><strong>${escapeHtml(comment.name)}</strong><p>${escapeHtml(comment.text)}</p></div>
        </div>
      `).join("")
    : `<div class="empty-state"><strong>Start the conversation</strong><p>Your comment could help someone.</p></div>`;
}

document.getElementById("closeCommentsModal").addEventListener("click", () => closeModal(commentsModal));
commentsModal.addEventListener("click", (event) => {
  if (event.target === commentsModal) closeModal(commentsModal);
});
document.getElementById("commentForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const input = document.getElementById("commentInput");
  const text = input.value.trim();
  if (!text) return;
  const post = posts.find((item) => item.id === activeCommentPostId);
  if (!post) return;
  post.comments.push({ name: "Anita Kapoor", text });
  input.value = "";
  savePosts();
  renderComments(post);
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

searchInput.addEventListener("input", () => {
  if (currentView !== "explore") switchView("explore");
  renderPosts();
});

function renderSuggestedPeople() {
  document.getElementById("suggestedPeople").innerHTML = people.map((person) => `
    <div class="helper">
      <div class="avatar ${escapeHtml(person.className)}">${escapeHtml(person.initials)}</div>
      <div><strong>${escapeHtml(person.name)}</strong><small>${escapeHtml(person.role)}</small></div>
      <button class="mini-follow ${following.includes(person.handle) ? "following" : ""}" data-person="${escapeHtml(person.handle)}">${following.includes(person.handle) ? "Following" : person.mutual ? "Follow back" : "Follow"}</button>
    </div>
  `).join("");
}

document.getElementById("suggestedPeople").addEventListener("click", (event) => {
  const button = event.target.closest("[data-person]");
  if (!button) return;
  const handle = button.dataset.person;
  following = following.includes(handle) ? following.filter((item) => item !== handle) : [...following, handle];
  localStorage.setItem("saathiFollowing", JSON.stringify(following));
  renderSuggestedPeople();
  renderPosts();
});

document.querySelectorAll(".nav-item").forEach((item) => {
  item.addEventListener("click", () => switchView(item.dataset.view));
});

document.getElementById("openProfile").addEventListener("click", () => switchView("profile"));

document.querySelectorAll(".community").forEach((community) => {
  community.addEventListener("click", () => {
    currentTopic = community.dataset.topic;
    currentView = "home";
    switchView("home");
  });
});

function switchView(view) {
  currentView = view;
  document.querySelectorAll(".nav-item").forEach((item) => item.classList.toggle("active", item.dataset.view === view));
  document.querySelectorAll(".community").forEach((item) => item.classList.toggle("active", item.dataset.topic === currentTopic));

  const feedView = document.getElementById("feedView");
  const exploreView = document.getElementById("exploreView");
  const aiView = document.getElementById("aiView");
  const profileView = document.getElementById("profileView");
  const featureView = document.getElementById("featureView");
  feedView.hidden = !["home", "saved"].includes(view);
  exploreView.hidden = view !== "explore";
  aiView.hidden = view !== "ai";
  profileView.hidden = view !== "profile";
  featureView.hidden = !["marketplace", "jobs", "property", "contractors", "services", "career", "messages", "notifications", "admin"].includes(view);

  if (view === "home" || view === "saved") {
    const info = communityInfo[currentTopic];
    document.getElementById("feedEyebrow").textContent = view === "saved" ? "YOUR COLLECTION" : "COMMUNITY FEED";
    document.getElementById("feedTitle").textContent = view === "saved" ? "Saved Posts" : `${currentTopic}${currentTopic === "Career" ? " & Skills" : ""}`;
    document.getElementById("joinButton").textContent = view === "saved" ? "Manage" : "Joined";
    if (info) {
      document.getElementById("aboutTitle").textContent = info[0];
      document.getElementById("aboutText").textContent = info[1];
      document.getElementById("memberCount").textContent = info[2];
      document.getElementById("postCount").textContent = info[3];
    }
    renderPosts();
  }
  if (view === "explore") renderExplore();
  if (view === "ai") renderAI();
  if (view === "profile") renderProfile();
  if (["marketplace", "jobs", "property", "contractors", "services", "career", "messages", "notifications", "admin"].includes(view)) renderFeatureView(view);
}

function renderExplore() {
  const exploreView = document.getElementById("exploreView");
  const filteredPeople = people.filter((person) =>
    `${person.name} ${person.handle} ${person.role}`.toLowerCase().includes(searchInput.value.trim().toLowerCase())
  );
  exploreView.innerHTML = `
    <div class="panel-heading"><p class="eyebrow">DISCOVER</p><h1>Explore Saathi</h1></div>
    <div class="explore-grid">
      ${filteredPeople.map((person) => `
        <article class="person-card">
          <div class="avatar ${escapeHtml(person.className)}">${escapeHtml(person.initials)}</div>
          <strong>${escapeHtml(person.name)}</strong>
          <small>${escapeHtml(person.handle)} · ${escapeHtml(person.role)}</small>
          <button class="follow-button ${following.includes(person.handle) ? "following" : ""}" data-explore-follow="${escapeHtml(person.handle)}">${following.includes(person.handle) ? "Following" : person.mutual ? "Follow back" : "Follow"}</button>
        </article>
      `).join("")}
    </div>
  `;
  exploreView.querySelectorAll("[data-explore-follow]").forEach((button) => {
    button.addEventListener("click", () => {
      const handle = button.dataset.exploreFollow;
      following = following.includes(handle) ? following.filter((item) => item !== handle) : [...following, handle];
      localStorage.setItem("saathiFollowing", JSON.stringify(following));
      renderExplore();
      renderSuggestedPeople();
    });
  });
}

function aiReply(message) {
  const text = message.toLowerCase();
  if (/career|job|interview|resume|cv|salary|promotion/.test(text)) {
    return "Career ke liye ek simple 3-step plan: (1) apna target role aur 3 core skills likhein, (2) har week ek practical project ya mock interview karein, (3) progress ko mentors ya trusted people ke saath review karein. Agar aap interview ke baare me specific pooch rahe hain, job description aur aapka experience share karein.";
  }
  if (/study|exam|learn|college|school|syllabus|math/.test(text)) {
    return "Study plan ko manageable banaiye: 25-45 minute focused sessions, 5 minute break, aur har session ke baad ek short recall test. Pehle weak topic, phir practice questions, aur daily 10 minute revision. Exams ke liye syllabus aur available days share karein, to main plan outline kar sakta hoon.";
  }
  if (/health|anxiety|stress|sleep|exercise|fitness|depression|lonely/.test(text)) {
    return "Aapki feeling important hai. Gentle breathing (4 seconds inhale, 6 seconds exhale), sufficient sleep, movement, aur trusted person se baat ek achha start ho sakta hai. Agar stress ya low mood intensifies ho, ya aap safe feel na karein, kisi qualified healthcare professional ya local emergency support se turant help lein.";
  }
  if (/hello|hi|namaste|hey/.test(text)) {
    return "Namaste! Main aapki study, career, health, relationships, aur everyday goals me ek friendly starting point de sakta hoon. Aap apni situation kuch details me batayein.";
  }
  return "Main aapki help karne ke liye yahan hoon. Thoda context share karein—goal kya hai, abhi kya challenge hai, aur kitna time available hai. Phir main small, practical next steps suggest karunga.";
}

function renderAI() {
  const aiView = document.getElementById("aiView");
  aiView.innerHTML = `
    <div class="ai-header">
      <div class="ai-badge">✦</div>
      <div><p class="eyebrow">FRIENDLY GUIDE</p><h1>Saathi AI</h1></div>
    </div>
    <div class="chat-window" id="chatWindow"></div>
    <div class="quick-prompts">
      <button data-prompt="Help me prepare for a job interview">Interview tips</button>
      <button data-prompt="Create a simple exam study plan">Study plan</button>
      <button data-prompt="I am stressed and need practical steps">Stress support</button>
    </div>
    <form class="ai-form" id="aiForm">
      <input id="aiInput" maxlength="500" required placeholder="Ask Saathi AI..." />
      <button type="submit">Send</button>
    </form>
  `;
  const chatWindow = document.getElementById("chatWindow");
  chatWindow.innerHTML = chatHistory.map((message) => `
    <div class="chat-message ${message.role}">
      ${message.role === "assistant" ? '<span class="chat-avatar">✦</span>' : ""}
      <p>${escapeHtml(message.text)}</p>
    </div>
  `).join("");
  chatWindow.scrollTop = chatWindow.scrollHeight;

  aiView.querySelectorAll("[data-prompt]").forEach((button) => {
    button.addEventListener("click", () => {
      document.getElementById("aiInput").value = button.dataset.prompt;
      document.getElementById("aiForm").requestSubmit();
    });
  });

  document.getElementById("aiForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const input = document.getElementById("aiInput");
    const message = input.value.trim();
    if (!message) return;
    chatHistory.push({ role: "user", text: message });
    chatHistory.push({ role: "assistant", text: aiReply(message) });
    chatHistory = chatHistory.slice(-20);
    localStorage.setItem("saathiChat", JSON.stringify(chatHistory));
    renderAI();
  });
}

function renderProfile() {
  const profileView = document.getElementById("profileView");
  const ownPosts = posts.filter((post) => post.handle === "@anitak");
  profileView.innerHTML = `
    <div class="profile-cover"></div>
    <div class="profile-header">
      <div class="avatar profile-avatar avatar-me">AK</div>
      <button class="profile-edit" id="editProfile">Edit Profile</button>
    </div>
    <div class="profile-info">
      <h1>Anita Kapoor</h1>
      <p>@anitak · Career & Study Community</p>
      <div class="profile-stats"><span><strong>${following.length}</strong> Following</span><span><strong>1.8K</strong> Followers</span><span><strong>${ownPosts.length}</strong> Posts</span></div>
    </div>
  `;
  document.getElementById("editProfile").addEventListener("click", () => showToast("Profile editor coming soon"));
}

const featureMeta = {
  marketplace: ["Marketplace", "Buy and sell products nearby", "Buy & Sell"],
  jobs: ["Jobs & Recruitment", "Find work or hire talent", "Post Job"],
  property: ["Property", "Buy, sell or rent properties", "Post Property"],
  contractors: ["Construction & Contractors", "Find or offer construction work", "Post Project"],
  services: ["Services", "Offer or find local services", "Offer Service"],
  career: ["Career & Education", "Courses, guidance and opportunities", "Add Opportunity"],
  messages: ["Messages", "Chat directly with people", "New Message"],
  notifications: ["Notifications", "Your latest activity", ""],
  admin: ["Admin Dashboard", "Manage users, posts, listings and reports", ""],
};

const defaultListings = [
  { id: 1, category: "marketplace", title: "Honda Activa 6G", description: "Well-maintained, single owner, 2022 model.", price: "₹62,000", location: "Indore", phone: "+91 90000 00001", image: "", seller: "Riya Sharma", status: "active" },
  { id: 2, category: "jobs", title: "Junior Sales Executive", description: "Field sales role with training and incentive-based growth.", price: "₹18,000-25,000/month", location: "Bhopal", phone: "+91 90000 00002", image: "", seller: "Career Roots HR", status: "active" },
  { id: 3, category: "property", title: "2 BHK Apartment", description: "Family apartment with parking and 24-hour water.", price: "₹14,500/month", location: "Pune", phone: "+91 90000 00003", image: "", seller: "Vikram Kumar", status: "active" },
  { id: 4, category: "contractors", title: "House Renovation Work", description: "Need a verified contractor for a 2-floor renovation.", price: "Budget ₹8 lakh", location: "Jaipur", phone: "+91 90000 00004", image: "", seller: "Anita Kapoor", status: "active" },
  { id: 5, category: "services", title: "Home Tutoring", description: "Mathematics and science tutoring for classes 8-12.", price: "₹300/hour", location: "Indore", phone: "+91 90000 00005", image: "", seller: "Arjun Mehta", status: "active" },
  { id: 6, category: "career", title: "Digital Marketing Course", description: "Beginner-friendly course with projects and placement guidance.", price: "₹4,999", location: "Online", phone: "+91 90000 00006", image: "", seller: "Saathi Academy", status: "active" },
];

let listings = readStorage("saathiListings", defaultListings);
let supabaseClient = null;
let otpSent = false;

function getSupabaseConfig() {
  return readStorage("saathiSupabase", { url: "", anonKey: "" });
}

function initSupabase() {
  const config = getSupabaseConfig();
  if (!config.url || !config.anonKey || !window.supabase) return null;
  try {
    supabaseClient = window.supabase.createClient(config.url, config.anonKey);
    return supabaseClient;
  } catch (error) {
    console.error("Supabase configuration error", error);
    return null;
  }
}

initSupabase();

function renderFeatureView(view) {
  const featureView = document.getElementById("featureView");
  const meta = featureMeta[view];
  if (!meta) return;

  if (view === "messages") {
    featureView.innerHTML = `
      <div class="panel-heading"><p class="eyebrow">DIRECT CHAT</p><h1>${meta[0]}</h1></div>
      <div class="messages-layout">
        <aside class="conversation-list"><strong>Conversations</strong>${people.map((person) => `<button class="conversation" data-chat="${escapeHtml(person.name)}"><span class="avatar ${escapeHtml(person.className)}">${escapeHtml(person.initials)}</span><span><strong>${escapeHtml(person.name)}</strong><small>Tap to chat</small></span></button>`).join("")}</aside>
        <div class="chat-panel"><div id="chatMessages" class="chat-messages"><div class="empty-state"><strong>Select a conversation</strong></div></div><form id="directChatForm" class="direct-chat-form"><input id="directChatInput" required placeholder="Write a message..." /><button type="submit">Send</button></form></div>
      </div>`;
    let activeChat = "";
    featureView.querySelectorAll("[data-chat]").forEach((button) => {
      button.addEventListener("click", () => {
        activeChat = button.dataset.chat;
        document.getElementById("chatMessages").innerHTML = `<div class="chat-person">${escapeHtml(activeChat)}</div><p class="incoming-message">Hello! How can I help you?</p>`;
      });
    });
    document.getElementById("directChatForm").addEventListener("submit", (event) => {
      event.preventDefault();
      if (!activeChat) return showToast("Select a person first");
      const input = document.getElementById("directChatInput");
      const message = input.value.trim();
      if (!message) return;
      document.getElementById("chatMessages").insertAdjacentHTML("beforeend", `<p class="outgoing-message">${escapeHtml(message)}</p>`);
      input.value = "";
    });
    return;
  }

  if (view === "notifications") {
    const notifications = [
      ["♡", "Priya liked your post", "2 minutes ago"],
      ["◉", "Arjun started following you", "18 minutes ago"],
      ["◯", "Riya commented on your post", "1 hour ago"],
      ["▦", "Someone contacted you about your listing", "Yesterday"],
    ];
    featureView.innerHTML = `<div class="panel-heading"><p class="eyebrow">ACTIVITY</p><h1>${meta[0]}</h1></div><div class="notification-list">${notifications.map((item) => `<button class="notification-row"><span>${item[0]}</span><div><strong>${escapeHtml(item[1])}</strong><small>${escapeHtml(item[2])}</small></div></button>`).join("")}</div>`;
    return;
  }

  if (view === "admin") {
    const config = getSupabaseConfig();
    featureView.innerHTML = `
      <div class="panel-heading"><p class="eyebrow">CONTROL CENTER</p><h1>${meta[0]}</h1></div>
      <div class="admin-stats"><div><strong>${posts.length}</strong><span>Posts</span></div><div><strong>${listings.length}</strong><span>Listings</span></div><div><strong>${people.length}</strong><span>People</span></div><div><strong>${listings.filter((item) => item.status === "reported").length}</strong><span>Reports</span></div></div>
      <div class="admin-grid">
        <section class="admin-card"><h2>Supabase configuration</h2><form id="supabaseForm"><label>Project URL<input id="supabaseUrl" type="url" value="${escapeHtml(config.url)}" placeholder="https://project.supabase.co" /></label><label>Anon public key<input id="supabaseKey" value="${escapeHtml(config.anonKey)}" placeholder="Public anon key" /></label><button type="submit" class="publish-button">Connect</button></form></section>
        <section class="admin-card"><h2>Manage listings</h2><div class="admin-list">${listings.map((item) => `<div><strong>${escapeHtml(item.title)}</strong><span>${escapeHtml(item.category)} · ${escapeHtml(item.status)}</span><button data-delete-listing="${item.id}">Delete</button></div>`).join("")}</div></section>
      </div>`;
    document.getElementById("supabaseForm").addEventListener("submit", (event) => {
      event.preventEvent?.();
      event.preventDefault();
      const url = document.getElementById("supabaseUrl").value.trim().replace(/\/$/, "");
      const anonKey = document.getElementById("supabaseKey").value.trim();
      localStorage.setItem("saathiSupabase", JSON.stringify({ url, anonKey }));
      initSupabase();
      showToast(supabaseClient ? "Supabase connected" : "Check project URL and key");
    });
    featureView.querySelectorAll("[data-delete-listing]").forEach((button) => {
      button.addEventListener("click", () => {
        listings = listings.filter((item) => item.id !== Number(button.dataset.deleteListing));
        localStorage.setItem("saathiListings", JSON.stringify(listings));
        renderFeatureView("admin");
      });
    });
    return;
  }

  const filtered = listings.filter((item) => item.category === view);
  featureView.innerHTML = `
    <div class="feature-heading"><div><p class="eyebrow">DISCOVER</p><h1>${meta[0]}</h1><p>${meta[1]}</p></div><button class="ask-button feature-create" data-create-listing="${view}">${meta[2]}</button></div>
    <div class="filter-row"><label class="search-box"><span>⌕</span><input id="listingSearch" type="search" placeholder="Search ${meta[0]}..." /></label><select id="listingSort"><option value="recent">Recent</option><option value="price">Price</option></select></div>
    <div class="listing-grid">${filtered.length ? filtered.map((item) => `
      <article class="listing-card">
        ${item.image ? `<img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.title)}" />` : `<div class="listing-placeholder">${escapeHtml(item.category[0].toUpperCase())}</div>`}
        <div class="listing-copy"><span class="topic-pill">${escapeHtml(item.category)}</span><h2>${escapeHtml(item.title)}</h2><p>${escapeHtml(item.description)}</p><strong class="listing-price">${escapeHtml(item.price || "Price on request")}</strong><small>⌖ ${escapeHtml(item.location)}</small><div class="listing-actions"><a href="tel:${escapeHtml(item.phone)}">Call</a><button data-chat-seller="${escapeHtml(item.seller)}">Message</button></div></div>
      </article>`).join("") : `<div class="empty-state"><strong>No listings yet</strong><p>Create the first one.</p></div>`}</div>`;
  featureView.querySelector("[data-create-listing]").addEventListener("click", () => {
    document.getElementById("listingCategory").value = view;
    openModal(document.getElementById("listingModal"));
  });
  featureView.querySelectorAll("[data-chat-seller]").forEach((button) => {
    button.addEventListener("click", () => switchView("messages"));
  });
  const listingSearch = document.getElementById("listingSearch");
  listingSearch.addEventListener("input", () => {
    const query = listingSearch.value.toLowerCase();
    featureView.querySelectorAll(".listing-card").forEach((card) => {
      card.hidden = !card.textContent.toLowerCase().includes(query);
    });
  });
}

document.getElementById("openAiAssistant").addEventListener("click", () => switchView("ai"));
document.getElementById("viewPeople").addEventListener("click", () => switchView("explore"));

const storyCreate = document.getElementById("storyCreate");
if (storyCreate) {
  storyCreate.addEventListener("click", () => {
    const imageUrl = window.prompt("Add a story photo or video URL:");
    if (!imageUrl) return;
    const stories = readStorage("saathiStories", []);
    stories.unshift({ id: Date.now(), name: "Anita Kapoor", initials: "AK", imageUrl });
    localStorage.setItem("saathiStories", JSON.stringify(stories));
    showToast("Story published");
  });
}

const authModal = document.getElementById("authModal");
document.getElementById("openAuthModal").addEventListener("click", () => openModal(authModal));
document.getElementById("closeAuthModal").addEventListener("click", () => closeModal(authModal));
authModal.addEventListener("click", (event) => {
  if (event.target === authModal) closeModal(authModal);
});

document.getElementById("authForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  initSupabase();
  const phone = document.getElementById("authPhone").value.trim();
  const name = document.getElementById("authName").value.trim();
  const otp = document.getElementById("authOtp").value.trim();
  const status = document.getElementById("authStatus");

  if (!otpSent) {
    if (!phone) return;
    if (!supabaseClient) {
      status.textContent = "Supabase is not configured yet. Open Admin and connect a project.";
      switchView("admin");
      closeModal(authModal);
      return;
    }
    const { error } = await supabaseClient.auth.signInWithOtp({ phone });
    if (error) {
      status.textContent = error.message;
      return;
    }
    otpSent = true;
    document.getElementById("otpLabel").hidden = false;
    document.getElementById("authSubmit").textContent = "Verify OTP";
    status.textContent = "OTP sent to your mobile number.";
    return;
  }

  const { data, error } = await supabaseClient.auth.verifyOtp({ phone, token: otp, type: "sms" });
  if (error) {
    status.textContent = error.message;
    return;
  }
  if (name && data.user) {
    await supabaseClient.from("profiles").upsert({ id: data.user.id, full_name: name, phone });
  }
  document.getElementById("openAuthModal").textContent = "Account";
  status.textContent = "Signed in successfully.";
  otpSent = false;
  closeModal(authModal);
  showToast("Welcome to Saathi");
});

const listingModal = document.getElementById("listingModal");
document.getElementById("closeListingModal").addEventListener("click", () => closeModal(listingModal));
listingModal.addEventListener("click", (event) => {
  if (event.target === listingModal) closeModal(listingModal);
});

document.getElementById("listingForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const listing = {
    id: Date.now(),
    category: document.getElementById("listingCategory").value,
    title: document.getElementById("listingTitleInput").value.trim(),
    description: document.getElementById("listingDescription").value.trim(),
    price: document.getElementById("listingPrice").value.trim(),
    location: document.getElementById("listingLocation").value.trim(),
    image: document.getElementById("listingImage").value.trim(),
    phone: document.getElementById("listingPhone").value.trim(),
    seller: "Anita Kapoor",
    status: "active",
  };
  if (!listing.title || !listing.description || !listing.location || !listing.phone) return;

  listings.unshift(listing);
  localStorage.setItem("saathiListings", JSON.stringify(listings));
  initSupabase();
  if (supabaseClient) {
    const { data: { user } } = await supabaseClient.auth.getUser();
    await supabaseClient.from("listings").insert({
      owner_id: user?.id ?? null,
      category: listing.category,
      title: listing.title,
      description: listing.description,
      price: listing.price,
      location: listing.location,
      image_url: listing.image,
      contact_phone: listing.phone,
      status: "active",
    });
  }
  document.getElementById("listingForm").reset();
  closeModal(listingModal);
  switchView(listing.category);
  showToast("Listing published");
});

document.getElementById("themeButton").addEventListener("click", (event) => {
  event.stopPropagation();
  const open = themeMenu.classList.toggle("open");
  themeMenu.setAttribute("aria-hidden", String(!open));
});

themeMenu.addEventListener("click", (event) => {
  const button = event.target.closest("[data-theme]");
  if (!button) return;
  const theme = button.dataset.theme;
  document.documentElement.dataset.theme = theme;
  localStorage.setItem("saathiTheme", theme);
  themeMenu.classList.remove("open");
  themeMenu.setAttribute("aria-hidden", "true");
  showToast(`${theme === "dark" ? "Night" : theme[0].toUpperCase() + theme.slice(1)} theme applied`);
});

document.addEventListener("click", (event) => {
  if (!themeMenu.contains(event.target) && event.target !== document.getElementById("themeButton")) {
    themeMenu.classList.remove("open");
    themeMenu.setAttribute("aria-hidden", "true");
  }
});

const savedTheme = localStorage.getItem("saathiTheme");
if (savedTheme) document.documentElement.dataset.theme = savedTheme;

renderSuggestedPeople();
renderPosts();
