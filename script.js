// --- AI Rule/ML Hybrid Model for Fake Detection ---

function analyzeAccount(account) {
  // account: {username, profilePic, followers, following, posts, age}
  const signals = {};
  let score = 0, reasonCount = 0;

  // 1. Suspicious Username
  let numCount = (account.username.match(/\d/g) || []).length;
  signals.suspiciousUsername = false;
  if (account.username.toLowerCase().includes("bot")) {
    score += 1.5; signals.suspiciousUsername = true; reasonCount++;
  }
  if (numCount > 4) {
    score += 1.2; signals.suspiciousUsername = true; reasonCount++;
  }
  if (/^[a-z]{2,3}\d{5,}$/i.test(account.username)) {
    score += 1.2; signals.suspiciousUsername = true; reasonCount++;
  }

  // 2. Profile picture missing
  signals.noProfilePic = account.profilePic === "no";
  if (signals.noProfilePic) { score += 1.1; reasonCount++; }

  // 3. Very new account (<7 days)
  signals.veryNew = account.age < 7;
  if (signals.veryNew) { score += 1.3; reasonCount++; }

  // 4. Few followers, many following
  signals.fewFollowersManyFollowing = (account.followers < 8 && account.following > 80);
  if (signals.fewFollowersManyFollowing) { score += 1.3; reasonCount++; }

  // 5. Very few posts
  signals.fewPosts = account.posts < 3;
  if (signals.fewPosts) { score += 1.1; reasonCount++; }

  // 6. No followers
  signals.noFollowers = account.followers === 0;
  if (signals.noFollowers) { score += 0.7; reasonCount++; }

  // 7. Follows no one
  signals.noFollowing = account.following === 0;
  if (signals.noFollowing) { score += 0.6; reasonCount++; }

  // 8. High following/follower ratio
  signals.highRatio = account.followers > 0 && account.following / account.followers > 30;
  if (signals.highRatio) { score += 1.0; reasonCount++; }

  // --- ML-Style Probability (sigmoid) ---
  let fakeProb = Math.tanh(score / 5.5); // Normalizes to [0,1]
  return { fakeProb, signals, score: Math.round(score*100)/100, reasonCount };
}

// --- UI Logic ---

function showResult(account, analysis) {
  const resultCard = document.getElementById("result-card");
  resultCard.style.display = "";
  // Fake/Real Gauge
  const percent = Math.round(analysis.fakeProb * 100);
  let isFake = analysis.fakeProb > 0.55;
  let summary = `
    <span class="${isFake ? "fake" : "real"}">
      ${isFake ? "⚠️ Likely Fake Account" : "✅ Likely Real Account"}
    </span>
    <br>
    Fake Probability: <b>${percent}%</b>
  `;
  document.getElementById("result-summary").innerHTML = summary;
  // Explanation
  let explanations = [];
  if (analysis.signals.suspiciousUsername) explanations.push("Suspicious username pattern");
  if (analysis.signals.noProfilePic) explanations.push("No profile picture");
  if (analysis.signals.veryNew) explanations.push("Very new account");
  if (analysis.signals.fewFollowersManyFollowing) explanations.push("Low followers, following many");
  if (analysis.signals.fewPosts) explanations.push("Very few posts");
  if (analysis.signals.noFollowers) explanations.push("Zero followers");
  if (analysis.signals.noFollowing) explanations.push("Follows no one");
  if (analysis.signals.highRatio) explanations.push("Very high following/follower ratio");
  document.getElementById("explanation").innerHTML =
    explanations.length ?
    explanations.map(e => `<span>• ${e}</span>`).join("<br>") :
    "<span>No major suspicious signals detected.</span>";

  // Chart.js Pie
  if (window.riskChartObj) window.riskChartObj.destroy();
  const ctx = document.getElementById('riskChart').getContext('2d');
  window.riskChartObj = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels: ['Fake Probability', 'Real Probability'],
      datasets: [{
        data: [percent, 100-percent],
        backgroundColor: [isFake ? '#f54b7b' : '#23e8b4', '#e6f5ff'],
        borderWidth: 2
      }]
    },
    options: {
      cutout: '70%',
      plugins: { legend: { display: false } }
    }
  });
}

// --- Form Handler ---

document.getElementById("account-form").addEventListener("submit", function(e) {
  e.preventDefault();
  const account = {
    username: document.getElementById("username").value.trim(),
    profilePic: document.getElementById("profile-pic").value,
    followers: parseInt(document.getElementById("followers").value, 10),
    following: parseInt(document.getElementById("following").value, 10),
    posts: parseInt(document.getElementById("posts").value, 10),
    age: parseInt(document.getElementById("age").value, 10)
  };
  const analysis = analyzeAccount(account);
  showResult(account, analysis);
  document.getElementById("batch-card").style.display = "none";
});

// --- CSV Batch Upload Handler ---

document.getElementById("csv-input").addEventListener("change", handleCSVUpload);
document.querySelector(".csv-upload").addEventListener("click", () => {
  document.getElementById("csv-input").click();
});

function handleCSVUpload(evt) {
  const file = evt.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function(e) {
    const csv = e.target.result;
    const rows = csv.trim().split("\n");
    // Assume header: username,profilePic,followers,following,posts,age
    const table = [["Username","Fake %","Likely","Reason Count"]];
    let accounts = [];
    for (let i=1; i<rows.length; ++i) {
      const cols = rows[i].split(",");
      if (cols.length < 6) continue;
      let account = {
        username: cols[0].trim(),
        profilePic: cols[1].trim().toLowerCase(),
        followers: parseInt(cols[2], 10),
        following: parseInt(cols[3], 10),
        posts: parseInt(cols[4], 10),
        age: parseInt(cols[5], 10)
      };
      let analysis = analyzeAccount(account);
      accounts.push({account,analysis});
      table.push([
        account.username,
        Math.round(analysis.fakeProb*100) + "%",
        analysis.fakeProb > 0.55 ? "Fake" : "Real",
        analysis.reasonCount
      ]);
    }
    renderBatchTable(table, accounts);
  };
  reader.readAsText(file);
}

function renderBatchTable(table, accounts) {
  const wrapper = document.getElementById("batch-table-wrapper");
  let html = `<table class="batch-table"><tr>`;
  table[0].forEach(h => html += `<th>${h}</th>`);
  html += `</tr>`;
  for (let i=1; i<table.length; ++i) {
    const isFake = table[i][2] === "Fake";
    html += `<tr>`;
    table[i].forEach((cell,j) => {
      let cls = "";
      if (j === 2) cls = isFake ? "fake" : "real";
      html += `<td class="${cls}">${cell}</td>`;
    });
    html += `</tr>`;
  }
  html += `</table>`;
  wrapper.innerHTML = html;
  document.getElementById("batch-card").style.display = "";
  document.getElementById("result-card").style.display = "none";
}

// --- Example CSV Structure ---
// username,profilePic,followers,following,posts,age
// johndoe,yes,89,110,45,190
// bot001,no,0,130,0,2
// alice34,yes,22,60,17,80

// --- End ---