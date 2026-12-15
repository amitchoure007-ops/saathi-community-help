const categories = {
  marketplace: ["Marketplace", "Buy and sell products nearby", "Buy & Sell"],
  jobs: ["Jobs & Recruitment", "Find work or recruit talent", "Post a Job"],
  property: ["Property", "Buy, sell, and rent property", "Post Property"],
  contractors: ["Construction & Contractors", "Find construction projects and skilled workers", "Post a Project"],
  services: ["Services", "Offer or find trusted local services", "Offer a Service"],
  career: ["Career & Education", "Courses, career support, and opportunities", "Post an Opportunity"],
};

const communities = {
  Career: ["Career & Skills", "Career guidance, job opportunities, and professional growth."],
  Study: ["Study", "Study support, learning resources, and education opportunities."],
  Health: ["Health & Wellness", "Supportive wellbeing conversations; not a substitute for professional care."],
  Family: ["Family", "A respectful place for family and everyday life discussions."],
  Other: ["Community", "Share questions, ideas, and updates with the Saathi community."],
};

const storageKeys = {
  config: "saathiSupabaseConfig",
  theme: "saathiTheme",
};

function readStorage(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function escapeHtml(value) {
  const element = document.createElement("span");
  element.textContent = String(value ?? "");
  return element.innerHTML;
}

function initials(name = "") {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0] || "").join("").toUpperCase() || "?";
}

function avatarMarkup(profile, extraClass = "") {
  const label = initials(profile?.full_name);
  return profile?.avatar_url
    ? `<img class="avatar ${extraClass}" src="${escapeHtml(profile.avatar_url)}" alt="${escapeHtml(profile.full_name || "Profile photo")}" />`
    : `<span class="avatar ${extraClass}">${escapeHtml(label)}</span>`;
}

function timeAgo(value) {
  const elapsed = Math.max(0, Date.now() - new Date(value).getTime());
  const minutes = Math.floor(elapsed / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

function showToast(message, error = false) {
  const toast = document.getElementById("toast");
  toast.textContent = message;
  toast.classList.toggle("error", error);
  toast.classList.add("show");
  clearTimeout(showToast.timeout);
  showToast.timeout = setTimeout(() => toast.classList.remove("show"), 3200);
}

function openModal(element) {
  element.classList.add("open");
  element.setAttribute("aria-hidden", "false");
}

function closeModal(element) {
  element.classList.remove("open");
  element.setAttribute("aria-hidden", "true");
}

const state = {
  client: null,
  user: null,
  profile: null,
  isAdmin: false,
  posts: [],
  profiles: [],
  listings: [],
  following: new Set(),
  savedPosts: new Set(),
  activePostId: null,
  activeConversation: null,
  activeListing: null,
  viewedProfileId: null,
  guideHistory: [{ role: "assistant", content: "Namaste! Main Saathi hoon. Aap study, career, wellbeing, ya everyday challenge bata sakte hain." }],
  view: "home",
  topic: "Career",
  sort: "popular",
  search: "",
  channel: null,
};

const postModal = document.getElementById("postModal");
const authModal = document.getElementById("authModal");
const listingModal = document.getElementById("listingModal");
const commentsModal = document.getElementById("commentsModal");

function config() {
  return readStorage(storageKeys.config, { url: "", anonKey: "" });
}

function makeClient() {
  const settings = config();
  if (!settings.url || !settings.anonKey || !window.supabase?.createClient) return null;
  try {
    return window.supabase.createClient(settings.url, settings.anonKey);
  } catch (error) {
    console.error("Could not initialize Supabase", error);
    return null;
  }
}

function setBackendNotice() {
  const missing = !state.client;
  document.querySelectorAll("[data-backend-notice]").forEach((element) => {
    element.hidden = !missing;
  });
}

async function requireAccount() {
  if (state.user && state.client) return true;
  if (!state.client) {
    document.getElementById("backendSetup").hidden = false;
    document.getElementById("authStatus").textContent = "Connect the Supabase project in Admin setup first.";
    openModal(authModal);
    return false;
  }
  document.getElementById("authStatus").textContent = "Sign in with your mobile number to continue.";
  openModal(authModal);
  return false;
}

async function uploadFile(bucket, file, isPublic = true) {
  if (!state.user || !state.client) throw new Error("Sign in before uploading files.");
  if (!file) return null;
  if (file.size > 15 * 1024 * 1024) throw new Error("Files must be smaller than 15 MB.");
  const path = `${state.user.id}/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "-")}`;
  const { error } = await state.client.storage.from(bucket).upload(path, file, {
    contentType: file.type || "application/octet-stream",
    upsert: false,
  });
  if (error) throw error;
  if (isPublic) {
    return { path, url: state.client.storage.from(bucket).getPublicUrl(path).data.publicUrl };
  }
  return { path, url: null };
}

async function loadAccount() {
  if (!state.client) return;
  const { data: sessionData, error: sessionError } = await state.client.auth.getSession();
  if (sessionError) throw sessionError;
  state.user = sessionData.session?.user ?? null;
  if (!state.user) {
    state.profile = null;
    state.isAdmin = false;
    updateAccountUI();
    return;
  }

  const [profileResult, followResult, savedResult, adminResult] = await Promise.all([
    state.client.from("profiles").select("*").eq("id", state.user.id).maybeSingle(),
    state.client.from("follows").select("following_id").eq("follower_id", state.user.id),
    state.client.from("saved_posts").select("post_id").eq("user_id", state.user.id),
    state.client.rpc("is_saathi_admin"),
  ]);
  if (profileResult.error) throw profileResult.error;
  if (followResult.error) throw followResult.error;
  if (savedResult.error) throw savedResult.error;
  state.profile = profileResult.data;
  state.following = new Set((followResult.data || []).map((row) => row.following_id));
  state.savedPosts = new Set((savedResult.data || []).map((row) => row.post_id));
  state.isAdmin = !adminResult.error && adminResult.data === true;
  updateAccountUI();
}

function updateAccountUI() {
  const name = state.profile?.full_name || state.user?.phone || "Guest";
  const avatar = initials(name);
  document.getElementById("sidebarName").textContent = name;
  document.getElementById("sidebarHandle").textContent = state.profile?.username ? `@${state.profile.username}` : state.user ? "Saathi member" : "Sign in to join";
  document.getElementById("sidebarAvatar").innerHTML = avatarMarkup(state.profile, "avatar-me");
  document.getElementById("composerAvatar").innerHTML = avatarMarkup(state.profile, "avatar-me");
  document.getElementById("commentAvatar").innerHTML = avatarMarkup(state.profile, "avatar-me");
  document.getElementById("sidebarAvatar").classList.toggle("avatar", !state.profile?.avatar_url);
  document.getElementById("composerAvatar").classList.toggle("avatar", !state.profile?.avatar_url);
  document.getElementById("commentAvatar").classList.toggle("avatar", !state.profile?.avatar_url);
  document.getElementById("openAuthModal").textContent = state.user ? "Sign out" : "Sign in";
}

function requireBackend() {
  if (state.client) return true;
  showToast("Connect your Supabase project from Admin setup to use shared features.", true);
  return false;
}

async function loadPosts() {
  if (!state.client) {
    state.posts = [];
    renderPosts();
    return;
  }
  let query = state.client.from("posts").select("*").eq("status", "active").order("created_at", { ascending: false }).limit(100);
  if (state.view === "home" && state.topic) query = query.eq("topic", state.topic);
  const { data, error } = await query;
  if (error) throw error;
  state.posts = data || [];
  const ids = state.posts.map((post) => post.owner_id);
  if (ids.length) {
    const { data: profiles, error: profileError } = await state.client.from("profiles").select("id,full_name,username,avatar_url").in("id", ids);
    if (profileError) throw profileError;
    const profilesById = new Map(state.profiles.map((profile) => [profile.id, profile]));
    for (const profile of profiles || []) profilesById.set(profile.id, profile);
    state.profiles = [...profilesById.values()];
  }
  if (state.user && state.posts.length) {
    const { data: likes, error: likeError } = await state.client.from("post_likes").select("post_id").eq("user_id", state.user.id).in("post_id", state.posts.map((post) => post.id));
    if (likeError) throw likeError;
    state.likedPosts = new Set((likes || []).map((row) => row.post_id));
  } else {
    state.likedPosts = new Set();
  }
  renderPosts();
}

function profileFor(id) {
  return state.profiles.find((profile) => profile.id === id);
}

function renderPosts() {
  const container = document.getElementById("postsContainer");
  const query = state.search.toLowerCase();
  let posts = state.posts.filter((post) => {
    const profile = profileFor(post.owner_id);
    return `${post.title} ${post.body} ${post.topic} ${profile?.full_name || ""} ${profile?.username || ""}`.toLowerCase().includes(query);
  });
  if (state.view === "saved") posts = posts.filter((post) => state.savedPosts.has(post.id));
  if (state.sort === "unanswered") posts = posts.filter((post) => post.comment_count === 0);
  if (state.sort === "popular") posts.sort((a, b) => (b.like_count || 0) - (a.like_count || 0));
  document.getElementById("postCount").textContent = state.posts.length;
  container.innerHTML = posts.length ? posts.map((post) => {
    const author = profileFor(post.owner_id);
    const liked = state.likedPosts?.has(post.id);
    const saved = state.savedPosts.has(post.id);
    return `<article class="post" id="post-${escapeHtml(post.id)}" data-post-id="${escapeHtml(post.id)}">
      <div class="post-head"><button class="avatar-link" data-profile-id="${escapeHtml(post.owner_id)}">${avatarMarkup(author)}</button><div class="post-author"><div><button class="author-link" data-profile-id="${escapeHtml(post.owner_id)}"><strong>${escapeHtml(author?.full_name || "Saathi member")}</strong></button><span>@${escapeHtml(author?.username || "member")}</span></div><small>${escapeHtml(timeAgo(post.created_at))}</small></div>
      ${state.user && post.owner_id !== state.user.id ? `<button class="follow-button ${state.following.has(post.owner_id) ? "following" : ""}" data-action="follow" data-user-id="${escapeHtml(post.owner_id)}">${state.following.has(post.owner_id) ? "Following" : "Follow"}</button>` : ""}
      </div>
      <div class="post-copy"><h3>${escapeHtml(post.title)}</h3><p class="post-body">${escapeHtml(post.body)}</p>${post.media_url ? (post.media_type?.startsWith("video/") ? `<video class="post-image" src="${escapeHtml(post.media_url)}" controls preload="metadata"></video>` : `<img class="post-image" src="${escapeHtml(post.media_url)}" alt="${escapeHtml(post.title)}" loading="lazy" />`) : ""}<span class="topic-pill">${escapeHtml(post.topic)}</span></div>
      <div class="post-actions"><button class="post-action ${liked ? "liked" : ""}" data-action="like"><span class="action-icon">${liked ? "♥" : "♡"}</span><span>${Number(post.like_count) || 0}</span></button><button class="post-action" data-action="comment"><span class="action-icon">◯</span><span>${Number(post.comment_count) || 0}</span></button><button class="post-action" data-action="share"><span class="action-icon">↗</span><span>Share</span></button><button class="post-action ${saved ? "saved" : ""}" data-action="save"><span class="action-icon">${saved ? "★" : "☆"}</span><span>${saved ? "Saved" : "Save"}</span></button><button class="post-action" data-action="report" aria-label="Report post">Report</button></div>
    </article>`;
  }).join("") : `<div class="empty-state"><strong>${state.client ? "No posts here yet" : "Connect Saathi to get started"}</strong><p>${state.client ? "Be the first to share something with this community." : "Use Admin setup to connect a Supabase project for shared accounts and content."}</p></div>`;
}

async function refreshSocial() {
  await Promise.all([loadPosts(), loadStories(), loadSuggestedPeople()]);
}

async function submitPost(event) {
  event.preventDefault();
  if (!(await requireAccount())) return;
  const title = document.getElementById("postTitle").value.trim();
  const body = document.getElementById("postBody").value.trim();
  const topic = document.getElementById("postTopic").value;
  const file = document.getElementById("postMedia").files[0];
  if (!title || !body) return;
  try {
    let media = null;
    if (file) media = await uploadFile("public-media", file);
    const { error } = await state.client.from("posts").insert({
      owner_id: state.user.id, title, body, topic,
      media_url: media?.url ?? null, media_path: media?.path ?? null, media_type: file?.type ?? null,
    });
    if (error) throw error;
    event.target.reset();
    closeModal(postModal);
    state.view = "home";
    state.topic = topic;
    await loadPosts();
    showToast("Post published.");
  } catch (error) {
    showToast(error.message || "Could not publish the post.", true);
  }
}

async function handlePostAction(event) {
  const profileLink = event.target.closest("[data-profile-id]");
  if (profileLink) {
    state.viewedProfileId = profileLink.dataset.profileId;
    await switchView("profile");
    return;
  }
  const button = event.target.closest("[data-action]");
  const article = button?.closest("[data-post-id]");
  if (!button || !article) return;
  const postId = article.dataset.postId;
  const action = button.dataset.action;
  if (action === "share") {
    const shareData = { title: article.querySelector("h3").textContent, url: `${location.origin}${location.pathname}#post-${postId}` };
    try {
      if (navigator.share) await navigator.share(shareData);
      else {
        await navigator.clipboard.writeText(shareData.url);
        showToast("Post link copied.");
      }
    } catch (error) {
      if (error.name !== "AbortError") showToast("Could not share the post.", true);
    }
    return;
  }
  if (!(await requireAccount())) return;
  try {
    if (action === "like") {
      const alreadyLiked = state.likedPosts.has(postId);
      const result = alreadyLiked
        ? await state.client.from("post_likes").delete().eq("post_id", postId).eq("user_id", state.user.id)
        : await state.client.from("post_likes").insert({ post_id: postId, user_id: state.user.id });
      if (result.error) throw result.error;
      if (alreadyLiked) state.likedPosts.delete(postId); else state.likedPosts.add(postId);
      await loadPosts();
    }
    if (action === "save") {
      const alreadySaved = state.savedPosts.has(postId);
      const result = alreadySaved
        ? await state.client.from("saved_posts").delete().eq("post_id", postId).eq("user_id", state.user.id)
        : await state.client.from("saved_posts").insert({ post_id: postId, user_id: state.user.id });
      if (result.error) throw result.error;
      if (alreadySaved) state.savedPosts.delete(postId); else state.savedPosts.add(postId);
      renderPosts();
    }
    if (action === "comment") {
      state.activePostId = postId;
      await loadComments(postId);
      openModal(commentsModal);
    }
    if (action === "follow") await toggleFollow(button.dataset.userId);
    if (action === "report") await reportContent("post", postId);
  } catch (error) {
    showToast(error.message || "That action could not be completed.", true);
  }
}

async function loadComments(postId) {
  const { data, error } = await state.client.from("comments").select("id,body,created_at,author_id").eq("post_id", postId).eq("status", "active").order("created_at");
  if (error) throw error;
  const ids = [...new Set((data || []).map((comment) => comment.author_id))];
  const profiles = ids.length ? await state.client.from("profiles").select("id,full_name,username").in("id", ids) : { data: [] };
  if (profiles.error) throw profiles.error;
  const byId = new Map((profiles.data || []).map((profile) => [profile.id, profile]));
  document.getElementById("commentsList").innerHTML = data?.length ? data.map((comment) => {
    const author = byId.get(comment.author_id);
    return `<div class="comment">${avatarMarkup(author)}<div><strong>${escapeHtml(author?.full_name || "Saathi member")}</strong><p>${escapeHtml(comment.body)}</p><small>${escapeHtml(timeAgo(comment.created_at))}</small></div></div>`;
  }).join("") : `<div class="empty-state"><strong>Start the conversation</strong><p>Share a helpful comment.</p></div>`;
}

async function submitComment(event) {
  event.preventDefault();
  if (!(await requireAccount()) || !state.activePostId) return;
  const input = document.getElementById("commentInput");
  const body = input.value.trim();
  if (!body) return;
  const { error } = await state.client.from("comments").insert({ post_id: state.activePostId, author_id: state.user.id, body });
  if (error) return showToast(error.message, true);
  input.value = "";
  await Promise.all([loadComments(state.activePostId), loadPosts()]);
}

async function toggleFollow(profileId) {
  if (profileId === state.user.id) return;
  const following = state.following.has(profileId);
  const result = following
    ? await state.client.from("follows").delete().eq("follower_id", state.user.id).eq("following_id", profileId)
    : await state.client.from("follows").insert({ follower_id: state.user.id, following_id: profileId });
  if (result.error) throw result.error;
  if (following) state.following.delete(profileId); else state.following.add(profileId);
  await Promise.all([loadPosts(), loadSuggestedPeople()]);
}

async function loadSuggestedPeople() {
  const target = document.getElementById("suggestedPeople");
  if (!state.client) {
    target.innerHTML = `<p class="empty-note">People you discover will appear here.</p>`;
    return;
  }
  let query = state.client.from("profiles").select("id,full_name,username,bio,avatar_url,city").order("created_at", { ascending: false }).limit(8);
  if (state.user) query = query.neq("id", state.user.id);
  const { data, error } = await query;
  if (error) throw error;
  const profilesById = new Map(state.profiles.map((profile) => [profile.id, profile]));
  for (const profile of data || []) profilesById.set(profile.id, profile);
  state.profiles = [...profilesById.values()];
  target.innerHTML = data?.length ? data.map((profile) => `<div class="helper">${avatarMarkup(profile)}<div><strong>${escapeHtml(profile.full_name || "Saathi member")}</strong><small>${escapeHtml(profile.city || profile.bio || "Community member")}</small></div><button class="mini-follow ${state.following.has(profile.id) ? "following" : ""}" data-follow-person="${escapeHtml(profile.id)}">${state.following.has(profile.id) ? "Following" : "Follow"}</button></div>`).join("") : `<p class="empty-note">No member profiles yet. Invite someone to join.</p>`;
}

async function loadStories() {
  const target = document.getElementById("stories");
  if (!state.client) {
    target.innerHTML = `<button class="story story-me" id="storyCreate"><span class="story-avatar avatar avatar-me">${escapeHtml(initials(state.profile?.full_name))}<small>+</small></span><span>Your story</span></button>`;
    document.getElementById("storyCreate").addEventListener("click", createStory);
    return;
  }
  const { data, error } = await state.client.from("stories").select("id,owner_id,media_url,media_type,expires_at").gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false }).limit(30);
  if (error) throw error;
  const ids = [...new Set((data || []).map((story) => story.owner_id))];
  const peopleResult = ids.length ? await state.client.from("profiles").select("id,full_name").in("id", ids) : { data: [] };
  if (peopleResult.error) throw peopleResult.error;
  const storyPeople = new Map((peopleResult.data || []).map((person) => [person.id, person]));
  target.innerHTML = `<button class="story story-me" id="storyCreate"><span class="story-avatar avatar avatar-me">${escapeHtml(initials(state.profile?.full_name))}<small>+</small></span><span>Your story</span></button>${(data || []).map((story) => {
    const person = storyPeople.get(story.owner_id);
    return `<button class="story" data-open-story="${escapeHtml(story.id)}" data-story-url="${escapeHtml(story.media_url)}" data-story-type="${escapeHtml(story.media_type)}"><span class="story-avatar avatar">${escapeHtml(initials(person?.full_name))}</span><span>${escapeHtml(person?.full_name || "Member")}</span></button>`;
  }).join("")}`;
  document.getElementById("storyCreate").addEventListener("click", createStory);
  target.querySelectorAll("[data-open-story]").forEach((button) => button.addEventListener("click", () => viewStory(button.dataset.storyUrl, button.dataset.storyType)));
}

async function createStory() {
  if (!(await requireAccount())) return;
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "image/*,video/*";
  input.addEventListener("change", async () => {
    const file = input.files[0];
    if (!file) return;
    try {
      const media = await uploadFile("public-media", file);
      const { error } = await state.client.from("stories").insert({
        owner_id: state.user.id, media_path: media.path, media_url: media.url,
        media_type: file.type, expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      });
      if (error) throw error;
      await loadStories();
      showToast("Story published for 24 hours.");
    } catch (error) { showToast(error.message || "Could not publish story.", true); }
  });
  input.click();
}

function viewStory(url, type) {
  const viewer = document.getElementById("storyViewer");
  viewer.innerHTML = `${type?.startsWith("video/") ? `<video src="${escapeHtml(url)}" controls autoplay></video>` : `<img src="${escapeHtml(url)}" alt="Saathi story" />`}<button aria-label="Close">×</button>`;
  viewer.hidden = false;
  viewer.querySelector("button").addEventListener("click", () => { viewer.hidden = true; viewer.innerHTML = ""; });
}

async function loadListings(view) {
  if (!state.client) {
    state.listings = [];
    renderListings(view);
    return;
  }
  const { data, error } = await state.client.from("listings").select("*").eq("category", view).eq("status", "active").order("created_at", { ascending: false }).limit(100);
  if (error) throw error;
  state.listings = data || [];
  renderListings(view);
}

function renderListings(view) {
  const [title, description, createLabel] = categories[view];
  const target = document.getElementById("featureView");
  target.innerHTML = `<div class="feature-heading"><div><p class="eyebrow">SAATHI MARKETPLACE</p><h1>${title}</h1><p>${description}</p></div><button class="ask-button feature-create" id="createListing">${createLabel}</button></div>
    <div class="filter-row"><label class="search-box"><span>⌕</span><input id="listingSearch" type="search" placeholder="Search title, description, or location" /></label><select id="listingSort" aria-label="Sort listings"><option value="recent">Recent</option><option value="price-low">Price: low to high</option><option value="price-high">Price: high to low</option></select></div>
    <div class="listing-grid" id="listingGrid"></div>`;
  document.getElementById("createListing").addEventListener("click", async () => {
    if (!(await requireAccount())) return;
    document.getElementById("listingCategory").value = view;
    openModal(listingModal);
  });
  renderListingCards(view);
  document.getElementById("listingSearch").addEventListener("input", () => renderListingCards(view));
  document.getElementById("listingSort").addEventListener("change", () => renderListingCards(view));
}

function renderListingCards(view) {
  const query = document.getElementById("listingSearch").value.trim().toLowerCase();
  const sort = document.getElementById("listingSort").value;
  let listings = state.listings.filter((item) => `${item.title} ${item.description} ${item.location}`.toLowerCase().includes(query));
  if (sort === "price-low" || sort === "price-high") {
    listings = [...listings].sort((a, b) => {
      const priceA = Number((a.price || "").replace(/[^\d.]/g, "")) || 0;
      const priceB = Number((b.price || "").replace(/[^\d.]/g, "")) || 0;
      return sort === "price-low" ? priceA - priceB : priceB - priceA;
    });
  }
  document.getElementById("listingGrid").innerHTML = listings.length ? listings.map((item) => {
    const photo = item.image_urls?.[0];
    return `<article class="listing-card" data-listing-id="${escapeHtml(item.id)}">
      ${photo ? `<img src="${escapeHtml(photo)}" alt="${escapeHtml(item.title)}" loading="lazy" />` : `<div class="listing-placeholder">${escapeHtml(view.slice(0, 1).toUpperCase())}</div>`}
      <div class="listing-copy"><span class="topic-pill">${escapeHtml(item.category)}</span><h2>${escapeHtml(item.title)}</h2><p>${escapeHtml(item.description)}</p><strong class="listing-price">${escapeHtml(item.price || "Contact for price")}</strong><small>⌖ ${escapeHtml(item.location || "Location not specified")}</small><div class="listing-actions">${item.contact_phone ? `<a href="tel:${escapeHtml(item.contact_phone)}">Call</a>` : ""}<button data-contact-listing="${escapeHtml(item.id)}">Message seller</button><button data-report-listing="${escapeHtml(item.id)}">Report</button></div></div>
    </article>`;
  }).join("") : `<div class="empty-state"><strong>${state.client ? "No listings yet" : "Marketplace setup needed"}</strong><p>${state.client ? "Be the first to publish a listing in this category." : "Connect a Supabase project to create and discover shared listings."}</p></div>`;
  document.querySelectorAll("[data-contact-listing]").forEach((button) => button.addEventListener("click", async () => {
    if (!(await requireAccount())) return;
    state.activeListing = state.listings.find((item) => item.id === button.dataset.contactListing);
    if (state.activeListing?.owner_id === state.user.id) return showToast("This is your own listing.");
    state.view = "messages";
    await switchView("messages", state.activeListing?.owner_id);
  }));
  document.querySelectorAll("[data-report-listing]").forEach((button) => button.addEventListener("click", async () => {
    if (!(await requireAccount())) return;
    await reportContent("listing", button.dataset.reportListing);
  }));
}

async function submitListing(event) {
  event.preventDefault();
  if (!(await requireAccount())) return;
  const files = [...document.getElementById("listingMedia").files];
  try {
    const uploads = await Promise.all(files.map((file) => uploadFile("public-media", file)));
    const record = {
      owner_id: state.user.id,
      category: document.getElementById("listingCategory").value,
      title: document.getElementById("listingTitleInput").value.trim(),
      description: document.getElementById("listingDescription").value.trim(),
      price: document.getElementById("listingPrice").value.trim(),
      location: document.getElementById("listingLocation").value.trim(),
      image_urls: uploads.map((item) => item.url),
      image_paths: uploads.map((item) => item.path),
      contact_phone: document.getElementById("listingPhone").value.trim(),
    };
    const { error } = await state.client.from("listings").insert(record);
    if (error) throw error;
    const view = record.category;
    event.target.reset();
    closeModal(listingModal);
    await switchView(view);
    showToast("Listing published.");
  } catch (error) { showToast(error.message || "Could not publish listing.", true); }
}

async function loadProfileView(profileId = state.user?.id) {
  const target = document.getElementById("profileView");
  if (!state.client) {
    target.innerHTML = `<div class="empty-state"><strong>Connect Saathi to view profiles</strong></div>`;
    return;
  }
  if (!profileId) {
    target.innerHTML = `<div class="empty-state"><strong>Sign in to create your profile</strong><p>Your profile and professional details stay connected to your account.</p><button class="publish-button" id="profileSignIn">Sign in</button></div>`;
    document.getElementById("profileSignIn").addEventListener("click", () => openModal(authModal));
    return;
  }
  const ownProfile = profileId === state.user?.id;
  const profileResult = ownProfile && state.profile
    ? { data: state.profile, error: null }
    : await state.client.from("profiles").select("id,full_name,username,bio,city,avatar_url").eq("id", profileId).maybeSingle();
  if (profileResult.error) throw profileResult.error;
  const profile = profileResult.data;
  if (!profile) {
    target.innerHTML = `<div class="empty-state"><strong>Profile not found</strong></div>`;
    return;
  }
  const [{ count: followers, error: followersError }, { count: following, error: followingError }, { count: postCount, error: postsError }, { data: jobProfile, error: jobError }, { data: resumeRecord, error: resumeError }, { data: profilePosts, error: profilePostsError }] = await Promise.all([
    state.client.from("follows").select("*", { count: "exact", head: true }).eq("following_id", profileId),
    state.client.from("follows").select("*", { count: "exact", head: true }).eq("follower_id", profileId),
    state.client.from("posts").select("*", { count: "exact", head: true }).eq("owner_id", profileId).eq("status", "active"),
    state.client.from("job_profiles").select("headline,skills,experience_years").eq("user_id", profileId).maybeSingle(),
    ownProfile ? state.client.from("resume_documents").select("storage_path").eq("user_id", profileId).maybeSingle() : Promise.resolve({ data: null, error: null }),
    state.client.from("posts").select("id,title,body,topic,created_at").eq("owner_id", profileId).eq("status", "active").order("created_at", { ascending: false }).limit(30),
  ]);
  for (const error of [followersError, followingError, postsError, jobError, resumeError, profilePostsError]) if (error) throw error;
  target.innerHTML = `<div class="profile-cover"></div><div class="profile-header">${avatarMarkup(profile, "profile-avatar")}${ownProfile ? "" : `<div class="public-profile-actions"><button class="follow-button ${state.following.has(profileId) ? "following" : ""}" id="profileFollow">${state.following.has(profileId) ? "Following" : "Follow"}</button><button class="cancel-button" id="profileMessage">Message</button></div>`}</div>
    <div class="profile-info"><h1>${escapeHtml(profile.full_name || "Your name")}</h1><p>@${escapeHtml(profile.username || "member")} ${profile.city ? `· ${escapeHtml(profile.city)}` : ""}</p><p>${escapeHtml(profile.bio || "")}</p>${jobProfile?.headline ? `<p><strong>${escapeHtml(jobProfile.headline)}</strong></p>` : ""}${jobProfile?.skills?.length ? `<p>${escapeHtml(jobProfile.skills.join(" · "))}</p>` : ""}<div class="profile-stats"><span><strong>${following || 0}</strong> Following</span><span><strong>${followers || 0}</strong> Followers</span><span><strong>${postCount || 0}</strong> Posts</span></div></div>
    ${ownProfile ? `<div class="profile-edit-grid"><section class="admin-card"><h2>Edit profile</h2><form id="profileForm"><label>Full name<input name="full_name" value="${escapeHtml(profile.full_name || "")}" maxlength="80" required /></label><label>Username<input name="username" value="${escapeHtml(profile.username || "")}" pattern="[a-zA-Z0-9_]{3,30}" maxlength="30" required /></label><label>City<input name="city" value="${escapeHtml(profile.city || "")}" maxlength="100" /></label><label>Bio<textarea name="bio" maxlength="500" rows="3">${escapeHtml(profile.bio || "")}</textarea></label><label>Profile photo<input name="avatar" type="file" accept="image/*" /></label><button class="publish-button" type="submit">Save profile</button></form></section>
    <section class="admin-card"><h2>Job seeker profile</h2><form id="jobProfileForm"><label>Professional headline<input name="headline" value="${escapeHtml(jobProfile?.headline || "")}" maxlength="120" /></label><label>Experience (years)<input name="experience_years" type="number" min="0" max="60" value="${escapeHtml(jobProfile?.experience_years ?? "")}" /></label><label>Skills (comma separated)<input name="skills" value="${escapeHtml((jobProfile?.skills || []).join(", "))}" maxlength="500" /></label><label>Resume (PDF)<input name="resume" type="file" accept="application/pdf" /></label>${resumeRecord?.storage_path ? `<button type="button" class="cancel-button" id="resumeLink">Open saved resume</button>` : ""}<button class="publish-button" type="submit">Save job profile</button></form></section></div>
    <button class="cancel-button signout-button" id="profileSignOut">Sign out</button>` : ""}<div class="profile-post-list"><h2>Public posts</h2>${(profilePosts || []).map((post) => `<article class="post"><h3>${escapeHtml(post.title)}</h3><p class="post-body">${escapeHtml(post.body)}</p><span class="topic-pill">${escapeHtml(post.topic)}</span></article>`).join("") || `<p class="empty-note">No public posts yet.</p>`}</div>`;
  if (!ownProfile) {
    document.getElementById("profileFollow").addEventListener("click", async () => {
      if (!(await requireAccount())) return;
      try { await toggleFollow(profileId); await loadProfileView(profileId); }
      catch (error) { showToast(error.message, true); }
    });
    document.getElementById("profileMessage").addEventListener("click", async () => {
      if (!(await requireAccount())) return;
      state.activeListing = null;
      await switchView("messages", profileId);
    });
    return;
  }
  document.getElementById("profileForm").addEventListener("submit", saveProfile);
  document.getElementById("jobProfileForm").addEventListener("submit", saveJobProfile);
  document.getElementById("profileSignOut").addEventListener("click", signOut);
  document.getElementById("resumeLink")?.addEventListener("click", async () => {
    const { data, error } = await state.client.storage.from("private-documents").createSignedUrl(resumeRecord.storage_path, 60);
    if (error) showToast(error.message, true); else window.open(data.signedUrl, "_blank", "noopener");
  });
}

async function saveProfile(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const fields = new FormData(form);
  try {
    let avatar_url = state.profile?.avatar_url ?? null;
    let avatar_path = state.profile?.avatar_path ?? null;
    const file = fields.get("avatar");
    if (file?.size) {
      const media = await uploadFile("public-media", file);
      avatar_url = media.url;
      avatar_path = media.path;
    }
    const { data, error } = await state.client.from("profiles").upsert({
      id: state.user.id, full_name: fields.get("full_name").trim(),
      username: fields.get("username").trim().toLowerCase(),
      city: fields.get("city").trim(), bio: fields.get("bio").trim(), avatar_url, avatar_path,
    }).select("*").single();
    if (error) throw error;
    state.profile = data;
    updateAccountUI();
    await loadProfileView();
    showToast("Profile saved.");
  } catch (error) { showToast(error.message || "Could not save your profile.", true); }
}

async function saveJobProfile(event) {
  event.preventDefault();
  const fields = new FormData(event.currentTarget);
  try {
    const current = await state.client.from("resume_documents").select("storage_path").eq("user_id", state.user.id).maybeSingle();
    if (current.error) throw current.error;
    let storage_path = current.data?.storage_path ?? null;
    const file = fields.get("resume");
    if (file?.size) {
      if (file.type !== "application/pdf") throw new Error("Please upload a PDF resume.");
      storage_path = (await uploadFile("private-documents", file, false)).path;
    }
    const { error } = await state.client.from("job_profiles").upsert({
      user_id: state.user.id,
      headline: fields.get("headline").trim(),
      experience_years: Number(fields.get("experience_years")) || 0,
      skills: fields.get("skills").split(",").map((skill) => skill.trim()).filter(Boolean),
    });
    if (error) throw error;
    if (storage_path) {
      const { error: resumeError } = await state.client.from("resume_documents").upsert({ user_id: state.user.id, storage_path });
      if (resumeError) throw resumeError;
    }
    await loadProfileView();
    showToast("Job seeker profile saved.");
  } catch (error) { showToast(error.message || "Could not save your job profile.", true); }
}

async function loadExplore() {
  const target = document.getElementById("exploreView");
  if (!state.client) {
    target.innerHTML = `<div class="panel-heading"><p class="eyebrow">DISCOVER</p><h1>Explore Saathi</h1></div><div class="empty-state"><strong>Connect Saathi to find members</strong></div>`;
    return;
  }
  const [discoveredResult, postsResult, listingsResult] = await Promise.all([
    state.client.from("profiles").select("id,full_name,username,bio,avatar_url,city").order("created_at", { ascending: false }).limit(500),
    state.search ? state.client.from("posts").select("id,title,body,topic,created_at,status").eq("status", "active").order("created_at", { ascending: false }).limit(300) : Promise.resolve({ data: [], error: null }),
    state.search ? state.client.from("listings").select("id,title,description,category,location,price,status").eq("status", "active").order("created_at", { ascending: false }).limit(300) : Promise.resolve({ data: [], error: null }),
  ]);
  for (const result of [discoveredResult, postsResult, listingsResult]) if (result.error) throw result.error;
  const discovered = discoveredResult.data || [];
  const query = state.search.toLowerCase();
  const people = (discovered || []).filter((person) => person.id !== state.user?.id && `${person.full_name} ${person.username} ${person.bio} ${person.city}`.toLowerCase().includes(query));
  const profileMap = new Map(state.profiles.map((profile) => [profile.id, profile]));
  for (const profile of discovered || []) profileMap.set(profile.id, profile);
  state.profiles = [...profileMap.values()];
  const matchingPosts = (postsResult.data || []).filter((post) => `${post.title} ${post.body} ${post.topic}`.toLowerCase().includes(query));
  const matchingListings = (listingsResult.data || []).filter((item) => `${item.title} ${item.description} ${item.category} ${item.location}`.toLowerCase().includes(query));
  const peopleSection = `<h2>${state.search ? "People" : "People to discover"}</h2><div class="explore-grid">${people.length ? people.map((person) => `<article class="person-card">${avatarMarkup(person)}<strong>${escapeHtml(person.full_name || "Saathi member")}</strong><small>@${escapeHtml(person.username || "member")} · ${escapeHtml(person.city || person.bio || "Community")}</small><button class="follow-button ${state.following.has(person.id) ? "following" : ""}" data-explore-follow="${escapeHtml(person.id)}">${state.following.has(person.id) ? "Following" : "Follow"}</button></article>`).join("") : `<p class="empty-note">No people found.</p>`}</div>`;
  const postsSection = state.search ? `<h2>Community posts</h2><div class="search-result-list">${matchingPosts.map((post) => `<button class="search-result" data-result-post="${escapeHtml(post.id)}"><strong>${escapeHtml(post.title)}</strong><small>${escapeHtml(post.topic)} · ${escapeHtml(timeAgo(post.created_at))}</small><span>${escapeHtml(post.body)}</span></button>`).join("") || `<p class="empty-note">No matching posts.</p>`}</div>` : "";
  const listingsSection = state.search ? `<h2>Marketplace listings</h2><div class="search-result-list">${matchingListings.map((item) => `<button class="search-result" data-result-listing="${escapeHtml(item.category)}"><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(item.category)} · ${escapeHtml(item.price || "")} · ${escapeHtml(item.location || "")}</small><span>${escapeHtml(item.description)}</span></button>`).join("") || `<p class="empty-note">No matching listings.</p>`}</div>` : "";
  target.innerHTML = `<div class="panel-heading"><p class="eyebrow">${state.search ? "SEARCH RESULTS" : "DISCOVER"}</p><h1>${state.search ? `Results for “${escapeHtml(state.search)}”` : "Explore Saathi"}</h1><p>Find people, community posts, and opportunities.</p></div>${peopleSection}${postsSection}${listingsSection}`;
  target.querySelectorAll("[data-explore-follow]").forEach((button) => button.addEventListener("click", async () => {
    if (!(await requireAccount())) return;
    try { await toggleFollow(button.dataset.exploreFollow); await loadExplore(); }
    catch (error) { showToast(error.message, true); }
  }));
  target.querySelectorAll("[data-result-post]").forEach((button) => button.addEventListener("click", async () => {
    state.view = "home";
    state.topic = state.posts.find((post) => post.id === button.dataset.resultPost)?.topic || "Career";
    await switchView("home");
    document.getElementById(`post-${CSS.escape(button.dataset.resultPost)}`)?.scrollIntoView({ behavior: "smooth" });
  }));
  target.querySelectorAll("[data-result-listing]").forEach((button) => button.addEventListener("click", () => switchView(button.dataset.resultListing)));
}

async function loadMessages(preselectedRecipient = null) {
  const target = document.getElementById("featureView");
  if (!state.user) {
    target.innerHTML = `<div class="panel-heading"><p class="eyebrow">PRIVATE MESSAGES</p><h1>Messages</h1></div><div class="empty-state"><strong>Sign in to message people</strong><button class="publish-button" id="messagesSignIn">Sign in</button></div>`;
    document.getElementById("messagesSignIn").addEventListener("click", () => openModal(authModal));
    return;
  }
  const { data: messages, error } = await state.client.from("messages").select("*").or(`sender_id.eq.${state.user.id},recipient_id.eq.${state.user.id}`).order("created_at", { ascending: true }).limit(200);
  if (error) throw error;
  const otherIds = [...new Set((messages || []).map((message) => message.sender_id === state.user.id ? message.recipient_id : message.sender_id))];
  if (preselectedRecipient && !otherIds.includes(preselectedRecipient)) otherIds.unshift(preselectedRecipient);
  const peopleResult = otherIds.length ? await state.client.from("profiles").select("id,full_name,username").in("id", otherIds) : { data: [] };
  if (peopleResult.error) throw peopleResult.error;
  const profileMap = new Map((peopleResult.data || []).map((person) => [person.id, person]));
  if (preselectedRecipient) state.activeConversation = preselectedRecipient;
  if (!state.activeConversation && otherIds.length) state.activeConversation = otherIds[0];
  if (state.channel) {
    await state.client.removeChannel(state.channel);
    state.channel = null;
  }
  target.innerHTML = `<div class="panel-heading"><p class="eyebrow">PRIVATE MESSAGES</p><h1>Messages</h1></div><div class="messages-layout"><aside class="conversation-list"><strong>Conversations</strong>${otherIds.length ? otherIds.map((id) => `<button class="conversation ${state.activeConversation === id ? "active" : ""}" data-conversation="${escapeHtml(id)}">${avatarMarkup(profileMap.get(id))}<span><strong>${escapeHtml(profileMap.get(id)?.full_name || "Saathi member")}</strong><small>@${escapeHtml(profileMap.get(id)?.username || "member")}</small></span></button>`).join("") : `<p class="empty-note">Start a conversation from a listing or a member profile.</p>`}</aside><div class="chat-panel"><div class="chat-messages" id="chatMessages"></div><form class="direct-chat-form" id="directChatForm"><input id="directChatInput" required maxlength="4000" placeholder="Write a private message..." /><button type="submit">Send</button></form></div></div>`;
  target.querySelectorAll("[data-conversation]").forEach((button) => button.addEventListener("click", () => {
    state.activeConversation = button.dataset.conversation;
    renderConversation(messages, profileMap);
  }));
  renderConversation(messages, profileMap);
  document.getElementById("directChatForm").addEventListener("submit", sendMessage);
  if (state.activeConversation) {
    const { error: readError } = await state.client.rpc("mark_saathi_thread_read", { other_user_id: state.activeConversation });
    if (readError) console.warn("Could not mark messages read", readError.message);
  }
  state.channel = state.client.channel(`messages-${state.user.id}`)
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, (payload) => {
      if (payload.new.sender_id === state.activeConversation || payload.new.recipient_id === state.activeConversation) {
        loadMessages(state.activeConversation).catch((error) => showToast(error.message, true));
      }
    })
    .subscribe();
}

function renderConversation(messages, profileMap) {
  const target = document.getElementById("chatMessages");
  if (!target) return;
  const selected = state.activeConversation;
  const person = profileMap.get(selected);
  const thread = (messages || []).filter((message) => message.sender_id === selected || message.recipient_id === selected);
  target.innerHTML = `<div class="chat-person">${escapeHtml(person?.full_name || "Conversation")}</div>${thread.map((message) => `<p class="${message.sender_id === state.user.id ? "outgoing-message" : "incoming-message"}">${escapeHtml(message.body)}<small>${escapeHtml(timeAgo(message.created_at))}</small></p>`).join("") || `<div class="empty-state"><strong>Say hello</strong></div>`}`;
  target.scrollTop = target.scrollHeight;
}

async function sendMessage(event) {
  event.preventDefault();
  if (!state.activeConversation) return showToast("Choose a conversation first.", true);
  const input = document.getElementById("directChatInput");
  const body = input.value.trim();
  if (!body) return;
  const { error } = await state.client.from("messages").insert({
    sender_id: state.user.id, recipient_id: state.activeConversation,
    listing_id: state.activeListing?.id || null, body,
  });
  if (error) return showToast(error.message, true);
  input.value = "";
  await loadMessages(state.activeConversation);
}

async function loadNotifications() {
  const target = document.getElementById("featureView");
  if (!state.user) {
    target.innerHTML = `<div class="panel-heading"><p class="eyebrow">ACTIVITY</p><h1>Notifications</h1></div><div class="empty-state"><strong>Sign in to see notifications</strong></div>`;
    return;
  }
  const { data, error } = await state.client.from("notifications").select("*").order("created_at", { ascending: false }).limit(100);
  if (error) throw error;
  target.innerHTML = `<div class="panel-heading"><p class="eyebrow">ACTIVITY</p><h1>Notifications</h1></div><div class="notification-list">${data?.length ? data.map((notice) => `<button class="notification-row ${notice.read ? "" : "unread"}" data-notification="${escapeHtml(notice.id)}"><span>${escapeHtml(notice.kind === "follow" ? "◉" : notice.kind === "message" ? "◌" : notice.kind === "listing_inquiry" ? "▦" : "♡")}</span><div><strong>${escapeHtml(notice.body)}</strong><small>${escapeHtml(timeAgo(notice.created_at))}</small></div></button>`).join("") : `<div class="empty-state"><strong>You're all caught up</strong><p>New follows, comments, and messages will show here.</p></div>`}</div>`;
  target.querySelectorAll("[data-notification]").forEach((button) => button.addEventListener("click", async () => {
    const { error: updateError } = await state.client.from("notifications").update({ read: true }).eq("id", button.dataset.notification);
    if (updateError) showToast(updateError.message, true); else button.classList.remove("unread");
  }));
}

async function reportContent(targetType, targetId) {
  const reason = window.prompt("Why are you reporting this content? (spam, scam, harassment, unsafe, other)");
  if (!reason?.trim()) return;
  const { error } = await state.client.from("reports").insert({
    reporter_id: state.user.id, target_type: targetType, target_id: targetId, reason: reason.trim(),
  });
  if (error) return showToast(error.message, true);
  showToast("Report sent to the moderation team.");
}

async function loadAdmin() {
  const target = document.getElementById("featureView");
  if (!state.client) {
    const settings = config();
    target.innerHTML = `<div class="panel-heading"><p class="eyebrow">INITIAL SETUP</p><h1>Connect Saathi</h1><p>Use your Supabase project URL and public anon key to enable shared accounts, posts, listings, and messaging.</p></div><section class="admin-card setup-card"><form id="supabaseForm"><label>Supabase project URL<input id="supabaseUrl" type="url" required value="${escapeHtml(settings.url)}" placeholder="https://your-project.supabase.co" /></label><label>Supabase public anon key<input id="supabaseKey" required value="${escapeHtml(settings.anonKey)}" autocomplete="off" /></label><button type="submit" class="publish-button">Connect project</button><p class="auth-status">Only the public anon key belongs in a browser. Never paste a service-role key.</p></form></section>`;
    document.getElementById("supabaseForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      const url = document.getElementById("supabaseUrl").value.trim().replace(/\/+$/, "");
      const anonKey = document.getElementById("supabaseKey").value.trim();
      if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url)) return showToast("Enter a valid Supabase project URL.", true);
      if (!anonKey) return showToast("Enter the project public anon key.", true);
      localStorage.setItem(storageKeys.config, JSON.stringify({ url, anonKey }));
      state.client = makeClient();
      if (!state.client) return showToast("Supabase SDK could not load. Check your connection and retry.", true);
      try {
        await loadAccount();
        await Promise.all([loadPosts(), loadListings("marketplace"), loadSuggestedPeople(), loadStories()]);
        await switchView("home");
        showToast("Supabase project connected.");
      } catch (error) { showToast(error.message || "Could not connect to Supabase.", true); }
    });
    return;
  }
  if (!state.user) {
    target.innerHTML = `<div class="panel-heading"><p class="eyebrow">CONTROL CENTER</p><h1>Admin dashboard</h1></div><div class="empty-state"><strong>Sign in with an administrator account</strong><p>Admin access is granted by a project administrator in Supabase.</p><button class="publish-button" id="adminSignIn">Sign in</button><button class="cancel-button" id="resetSupabase">Change Supabase project</button></div>`;
    document.getElementById("adminSignIn").addEventListener("click", () => openModal(authModal));
    document.getElementById("resetSupabase").addEventListener("click", resetConnection);
    return;
  }
  if (!state.isAdmin) {
    target.innerHTML = `<div class="panel-heading"><p class="eyebrow">CONTROL CENTER</p><h1>Admin dashboard</h1></div><div class="empty-state"><strong>Admin permissions required</strong><p>Your account is signed in, but it does not have the Saathi administrator role.</p><button class="cancel-button" id="resetSupabase">Change Supabase project</button></div>`;
    document.getElementById("resetSupabase").addEventListener("click", resetConnection);
    return;
  }
  const [postsResult, listingsResult, reportsResult, profilesResult] = await Promise.all([
    state.client.from("posts").select("id,title,status,created_at").order("created_at", { ascending: false }).limit(100),
    state.client.from("listings").select("id,title,category,status,created_at").order("created_at", { ascending: false }).limit(100),
    state.client.from("reports").select("id,target_type,target_id,reason,status,created_at").order("created_at", { ascending: false }).limit(100),
    state.client.from("profiles").select("id,full_name,username,created_at").order("created_at", { ascending: false }).limit(100),
  ]);
  for (const result of [postsResult, listingsResult, reportsResult, profilesResult]) if (result.error) throw result.error;
  const { data: suspendedRows, error: suspendedError } = await state.client.from("suspended_users").select("user_id");
  if (suspendedError) throw suspendedError;
  const suspendedIds = new Set((suspendedRows || []).map((row) => row.user_id));
  target.innerHTML = `<div class="panel-heading"><p class="eyebrow">CONTROL CENTER</p><h1>Admin dashboard</h1><p>Moderate user content and reports. Access is enforced by database policies.</p></div>
    <div class="admin-stats"><div><strong>${profilesResult.data.length}</strong><span>Recent members</span></div><div><strong>${postsResult.data.length}</strong><span>Posts</span></div><div><strong>${listingsResult.data.length}</strong><span>Listings</span></div><div><strong>${reportsResult.data.length}</strong><span>Reports</span></div></div>
    <div class="admin-grid"><section class="admin-card"><h2>Reports</h2><div class="admin-list">${reportsResult.data.map((report) => `<div><strong>${escapeHtml(report.target_type)} · ${escapeHtml(report.reason)}</strong><span>${escapeHtml(report.status)} · ${escapeHtml(timeAgo(report.created_at))}</span><button data-report-action="dismiss" data-id="${escapeHtml(report.id)}">Dismiss</button><button data-report-action="remove" data-id="${escapeHtml(report.id)}">Remove content</button></div>`).join("") || `<p class="empty-note">No reports.</p>`}</div><h2>Members</h2><div class="admin-list">${profilesResult.data.map((person) => `<div><strong>${escapeHtml(person.full_name || person.username)}</strong><span>@${escapeHtml(person.username)} · ${escapeHtml(timeAgo(person.created_at))}</span>${person.id === state.user.id ? "" : `<button data-suspend-user="${escapeHtml(person.id)}" data-suspended="${suspendedIds.has(person.id)}">${suspendedIds.has(person.id) ? "Restore" : "Suspend"}</button>`}</div>`).join("")}</div></section>
    <section class="admin-card"><h2>Listings</h2><div class="admin-list">${listingsResult.data.map((item) => `<div><strong>${escapeHtml(item.title)}</strong><span>${escapeHtml(item.category)} · ${escapeHtml(item.status)}</span><button data-moderate="listing" data-id="${escapeHtml(item.id)}" data-status="${item.status === "active" ? "hidden" : "active"}">${item.status === "active" ? "Hide" : "Restore"}</button></div>`).join("")}</div><h2>Posts</h2><div class="admin-list">${postsResult.data.map((item) => `<div><strong>${escapeHtml(item.title)}</strong><span>${escapeHtml(item.status)} · ${escapeHtml(timeAgo(item.created_at))}</span><button data-moderate="post" data-id="${escapeHtml(item.id)}" data-status="${item.status === "active" ? "hidden" : "active"}">${item.status === "active" ? "Hide" : "Restore"}</button></div>`).join("")}</div></section></div>
    <button class="cancel-button" id="resetSupabase">Change Supabase project</button>`;
  target.querySelectorAll("[data-moderate]").forEach((button) => button.addEventListener("click", async () => {
    const table = button.dataset.moderate === "post" ? "posts" : "listings";
    const { error } = await state.client.from(table).update({ status: button.dataset.status }).eq("id", button.dataset.id);
    if (error) showToast(error.message, true); else await loadAdmin();
  }));
  target.querySelectorAll("[data-report-action]").forEach((button) => button.addEventListener("click", async () => {
    const report = reportsResult.data.find((item) => item.id === button.dataset.id);
    if (!report) return;
    if (button.dataset.reportAction === "remove") {
      const table = report.target_type === "post" ? "posts" : report.target_type === "comment" ? "comments" : report.target_type === "profile" ? null : "listings";
      if (report.target_type === "profile") {
        const { error } = await state.client.from("suspended_users").upsert({ user_id: report.target_id, reason: report.reason, suspended_by: state.user.id });
        if (error) return showToast(error.message, true);
      }
      if (!table) {
        const { error } = await state.client.from("reports").update({ status: "reviewed" }).eq("id", report.id);
        if (error) return showToast(error.message, true);
        return loadAdmin();
      }
      const { error } = await state.client.from(table).update({ status: "removed" }).eq("id", report.target_id);
      if (error) return showToast(error.message, true);
    }
    const newStatus = button.dataset.reportAction === "dismiss" ? "dismissed" : "reviewed";
    const { error } = await state.client.from("reports").update({ status: newStatus }).eq("id", report.id);
    if (error) showToast(error.message, true); else await loadAdmin();
  }));
  target.querySelectorAll("[data-suspend-user]").forEach((button) => button.addEventListener("click", async () => {
    const userId = button.dataset.suspendUser;
    const isSuspended = button.dataset.suspended === "true";
    const result = isSuspended
      ? await state.client.from("suspended_users").delete().eq("user_id", userId)
      : await state.client.from("suspended_users").insert({ user_id: userId, suspended_by: state.user.id, reason: "Suspended by Saathi administrator" });
    if (result.error) showToast(result.error.message, true); else await loadAdmin();
  }));
  document.getElementById("resetSupabase").addEventListener("click", resetConnection);
}

async function resetConnection() {
  if (!window.confirm("Remove this browser's Saathi project connection?")) return;
  await state.client?.auth.signOut();
  localStorage.removeItem(storageKeys.config);
  state.client = null;
  state.user = null;
  state.profile = null;
  state.isAdmin = false;
  await switchView("admin");
}

async function loadCareer() {
  await loadListings("career");
}

function renderAI() {
  const target = document.getElementById("aiView");
  target.innerHTML = `<div class="ai-header"><div class="ai-badge">✧</div><div><p class="eyebrow">AI-POWERED FRIENDLY GUIDE</p><h1>Saathi Guide</h1></div></div><p class="guide-disclaimer">General information only—not medical, legal, or professional advice. Your conversation stays in this browser session.</p><div class="chat-window" id="guideMessages">${state.guideHistory.map((message) => `<div class="chat-message ${message.role}"><p>${escapeHtml(message.content)}</p></div>`).join("")}</div><p class="auth-status guide-status" id="guideStatus">${state.client ? state.user ? "" : "Sign in to chat securely." : "Connect Supabase and configure the Saathi Guide function to start."}</p><div class="quick-prompts"><button data-prompt="Help me prepare for an interview">Interview</button><button data-prompt="Make a study plan for my exam">Study plan</button><button data-prompt="I feel stressed and need next steps">Wellbeing</button></div><form class="ai-form" id="guideForm"><input id="guideInput" maxlength="1200" required placeholder="Ask Saathi Guide..." /><button type="submit">Send</button></form>`;
  target.querySelectorAll("[data-prompt]").forEach((button) => button.addEventListener("click", () => {
    document.getElementById("guideInput").value = button.dataset.prompt;
    document.getElementById("guideForm").requestSubmit();
  }));
  document.getElementById("guideForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const input = document.getElementById("guideInput");
    const message = input.value.trim();
    if (!message) return;
    if (!(await requireAccount())) return;
    state.guideHistory.push({ role: "user", content: message });
    const formButton = event.currentTarget.querySelector("button[type='submit']");
    formButton.disabled = true;
    document.getElementById("guideStatus").textContent = "Saathi is preparing a reply...";
    try {
      const { data, error } = await state.client.functions.invoke("saathi-guide", {
        body: { messages: state.guideHistory.slice(-12) },
      });
      if (error) throw error;
      if (typeof data?.reply !== "string" || !data.reply.trim()) throw new Error("Saathi Guide returned no reply.");
      state.guideHistory.push({ role: "assistant", content: data.reply.trim() });
    } catch (error) {
      state.guideHistory.pop();
      document.getElementById("guideStatus").textContent = error.message || "Saathi Guide could not reply.";
      formButton.disabled = false;
      return;
    }
    renderAI();
  });
}

async function switchView(view, recipientId = null) {
  state.view = view;
  document.querySelectorAll(".nav-item, .mobile-nav [data-view], .mobile-more-menu [data-view]").forEach((button) => button.classList.toggle("active", button.dataset.view === view));
  document.querySelectorAll(".community").forEach((button) => button.classList.toggle("active", button.dataset.topic === state.topic));
  document.getElementById("feedView").hidden = !["home", "saved"].includes(view);
  document.getElementById("exploreView").hidden = view !== "explore";
  document.getElementById("aiView").hidden = view !== "ai";
  document.getElementById("profileView").hidden = view !== "profile";
  document.getElementById("featureView").hidden = !([...Object.keys(categories), "messages", "notifications", "admin"].includes(view));

  try {
    if (view === "home" || view === "saved") {
      document.getElementById("feedEyebrow").textContent = view === "saved" ? "YOUR COLLECTION" : "COMMUNITY FEED";
      document.getElementById("feedTitle").textContent = view === "saved" ? "Saved Posts" : communities[state.topic]?.[0] || "Community";
      document.getElementById("aboutTitle").textContent = communities[state.topic]?.[0] || "Community";
      document.getElementById("aboutText").textContent = communities[state.topic]?.[1] || "";
      document.getElementById("joinButton").textContent = state.user ? "Joined" : "Join";
      await Promise.all([loadPosts(), loadStories()]);
    } else if (view === "explore") await loadExplore();
    else if (view === "ai") renderAI();
    else if (view === "profile") await loadProfileView(state.viewedProfileId || state.user?.id);
    else if (categories[view]) await loadListings(view);
    else if (view === "messages") await loadMessages(recipientId);
    else if (view === "notifications") await loadNotifications();
    else if (view === "admin") await loadAdmin();
  } catch (error) {
    console.error(`Could not load ${view}`, error);
    showToast(error.message || "Could not load this section.", true);
  }
}

async function signOut() {
  if (!state.client) return;
  const { error } = await state.client.auth.signOut();
  if (error) return showToast(error.message, true);
  state.user = null;
  state.profile = null;
  state.isAdmin = false;
  state.following.clear();
  state.savedPosts.clear();
  updateAccountUI();
  await switchView("home");
  showToast("You have signed out.");
}

async function handleAuth(event) {
  event.preventDefault();
  if (!state.client) {
    document.getElementById("backendSetup").hidden = false;
    document.getElementById("authStatus").textContent = "Connect a Supabase project before signing in.";
    return;
  }
  const phone = document.getElementById("authPhone").value.trim();
  const otp = document.getElementById("authOtp").value.trim();
  const fullName = document.getElementById("authName").value.trim();
  const status = document.getElementById("authStatus");
  const otpLabel = document.getElementById("otpLabel");
  const submit = document.getElementById("authSubmit");
  try {
    if (otpLabel.hidden) {
      const { error } = await state.client.auth.signInWithOtp({ phone, options: { data: { full_name: fullName } } });
      if (error) throw error;
      otpLabel.hidden = false;
      document.getElementById("authNameLabel").hidden = true;
      submit.textContent = "Verify OTP";
      status.textContent = "OTP sent. Enter the code from your SMS.";
    } else {
      const { data, error } = await state.client.auth.verifyOtp({ phone, token: otp, type: "sms" });
      if (error) throw error;
      if (fullName && data.user) {
        const { error: profileError } = await state.client.from("profiles").upsert({ id: data.user.id, full_name: fullName }, { onConflict: "id" });
        if (profileError) throw profileError;
      }
      await loadAccount();
      closeModal(authModal);
      await Promise.all([loadPosts(), loadStories(), loadSuggestedPeople()]);
      showToast("Welcome to Saathi.");
    }
  } catch (error) { status.textContent = error.message || "Authentication failed."; }
}

async function setupSupabaseForm(event) {
  event.preventDefault();
  const url = document.getElementById("supabaseUrl").value.trim().replace(/\/+$/, "");
  const anonKey = document.getElementById("supabaseKey").value.trim();
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url)) return showToast("Enter a valid Supabase project URL.", true);
  if (!anonKey) return showToast("Enter the public anon key.", true);
  localStorage.setItem(storageKeys.config, JSON.stringify({ url, anonKey }));
  state.client = makeClient();
  if (!state.client) return showToast("Supabase SDK failed to load; check your connection and retry.", true);
  try {
    await loadAccount();
    await Promise.all([loadPosts(), loadStories(), loadSuggestedPeople()]);
    await switchView("home");
    showToast("Supabase project connected.");
  } catch (error) { showToast(error.message || "Could not connect to the project.", true); }
}

function bindModal(element, closeButton) {
  document.getElementById(closeButton).addEventListener("click", () => closeModal(element));
  element.addEventListener("click", (event) => { if (event.target === element) closeModal(element); });
}

function bindEvents() {
  document.querySelectorAll(".nav-item, .mobile-nav [data-view], .mobile-more-menu [data-view]").forEach((button) => button.addEventListener("click", () => {
    if (button.dataset.view === "profile") state.viewedProfileId = null;
    document.getElementById("mobileMoreMenu").hidden = true;
    document.getElementById("mobileMoreButton").setAttribute("aria-expanded", "false");
    switchView(button.dataset.view);
  }));
  document.getElementById("mobileMoreButton").addEventListener("click", () => {
    const menu = document.getElementById("mobileMoreMenu");
    menu.hidden = !menu.hidden;
    document.getElementById("mobileMoreButton").setAttribute("aria-expanded", String(!menu.hidden));
  });
  document.querySelectorAll(".community").forEach((button) => button.addEventListener("click", async () => {
    state.topic = button.dataset.topic;
    await switchView("home");
  }));
  document.getElementById("openProfile").addEventListener("click", () => { state.viewedProfileId = null; switchView("profile"); });
  document.getElementById("openPostModal").addEventListener("click", async () => {
    if (await requireAccount()) openModal(postModal);
  });
  document.getElementById("composerButton").addEventListener("click", async () => {
    if (await requireAccount()) openModal(postModal);
  });
  document.getElementById("composerImage").addEventListener("click", async () => {
    if (await requireAccount()) openModal(postModal);
  });
  document.getElementById("postForm").addEventListener("submit", submitPost);
  document.getElementById("postsContainer").addEventListener("click", handlePostAction);
  document.getElementById("commentForm").addEventListener("submit", submitComment);
  document.querySelectorAll(".feed-tab").forEach((button) => button.addEventListener("click", async () => {
    document.querySelectorAll(".feed-tab").forEach((tab) => tab.classList.toggle("active", tab === button));
    state.sort = button.dataset.sort;
    await loadPosts();
  }));
  document.getElementById("suggestedPeople").addEventListener("click", async (event) => {
    const button = event.target.closest("[data-follow-person]");
    if (!button || !(await requireAccount())) return;
    try { await toggleFollow(button.dataset.followPerson); }
    catch (error) { showToast(error.message, true); }
  });
  document.getElementById("searchInput").addEventListener("input", async (event) => {
    state.search = event.target.value.trim();
    if (state.search && state.view !== "explore") await switchView("explore");
    else if (state.view === "home" || state.view === "saved") renderPosts();
    else if (state.view === "explore") await loadExplore();
    else if (categories[state.view]) renderListingCards(state.view);
  });
  document.getElementById("viewPeople").addEventListener("click", () => switchView("explore"));
  document.getElementById("openAiAssistant").addEventListener("click", () => switchView("ai"));
  document.getElementById("openAuthModal").addEventListener("click", () => state.user ? signOut() : openModal(authModal));
  document.getElementById("authForm").addEventListener("submit", handleAuth);
  document.getElementById("openSetup").addEventListener("click", async () => { closeModal(authModal); await switchView("admin"); });
  document.getElementById("listingForm").addEventListener("submit", submitListing);
  document.getElementById("themeButton").addEventListener("click", (event) => {
    event.stopPropagation();
    const menu = document.getElementById("themeMenu");
    const open = menu.classList.toggle("open");
    menu.setAttribute("aria-hidden", String(!open));
  });
  document.getElementById("themeMenu").addEventListener("click", (event) => {
    const button = event.target.closest("[data-theme]");
    if (!button) return;
    document.documentElement.dataset.theme = button.dataset.theme;
    localStorage.setItem(storageKeys.theme, button.dataset.theme);
    document.getElementById("themeMenu").classList.remove("open");
  });
  document.addEventListener("click", (event) => {
    if (!document.getElementById("themeMenu").contains(event.target) && event.target !== document.getElementById("themeButton")) {
      document.getElementById("themeMenu").classList.remove("open");
    }
  });
  bindModal(postModal, "closePostModal");
  document.getElementById("cancelPost").addEventListener("click", () => closeModal(postModal));
  bindModal(authModal, "closeAuthModal");
  bindModal(listingModal, "closeListingModal");
  bindModal(commentsModal, "closeCommentsModal");
  document.getElementById("supabaseForm")?.addEventListener("submit", setupSupabaseForm);
  document.querySelectorAll("[data-backend-notice]").forEach((element) => element.hidden = Boolean(state.client));
}

async function start() {
  const savedTheme = localStorage.getItem(storageKeys.theme);
  if (savedTheme) document.documentElement.dataset.theme = savedTheme;
  state.client = makeClient();
  bindEvents();
  updateAccountUI();
  if (state.client) {
    try {
      await loadAccount();
      await Promise.all([loadPosts(), loadStories(), loadSuggestedPeople()]);
      state.client.auth.onAuthStateChange((_event, session) => {
        state.user = session?.user ?? null;
        if (!state.user) {
          state.profile = null;
          state.following.clear();
          state.savedPosts.clear();
        }
        queueMicrotask(async () => {
          try { await loadAccount(); await refreshSocial(); }
          catch (error) { console.error("Session update failed", error); }
        });
      });
    } catch (error) {
      console.error("Saathi backend is not ready", error);
      showToast(`Backend setup required: ${error.message}`, true);
    }
  } else {
    await Promise.all([loadPosts(), loadStories(), loadSuggestedPeople()]);
  }
  setBackendNotice();
}

start();
