document.addEventListener('DOMContentLoaded', () => {
  /* --- Theming --- */
  const html = document.documentElement;
  const themeToggle = document.getElementById('theme-toggle');
  
  // Set initial theme based on system preference
  if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
    html.classList.add('dark');
  }

  themeToggle.addEventListener('click', () => {
    html.classList.toggle('dark');
  });

  /* --- DOM Elements --- */
  const uploadZone = document.getElementById('upload-zone');
  const pdfUpload = document.getElementById('pdf-upload');
  const uploadContent = document.getElementById('upload-content');
  const uploadProgress = document.getElementById('upload-progress');
  const uploadSuccess = document.getElementById('upload-success');
  const uploadBar = document.getElementById('upload-bar');
  const uploadPercent = document.getElementById('upload-percent');
  const uploadFilename = document.getElementById('upload-filename');
  const uploadStatus = document.getElementById('upload-status');
  const activeFilename = document.getElementById('active-filename');
  const btnRemovePdf = document.getElementById('btn-remove-pdf');
  
  const chatForm = document.getElementById('chat-form');
  const chatInput = document.getElementById('chat-input');
  const btnSend = document.getElementById('btn-send');
  const chatMessages = document.getElementById('chat-messages');

  const dashboardEmpty = document.getElementById('dashboard-empty');
  const dashboardContent = document.getElementById('dashboard-content');
  const tabBtns = document.querySelectorAll('.tab-btn');
  const tabPanes = document.querySelectorAll('.tab-pane');
  
  const toggleAnswers = document.getElementById('toggle-answers');
  
  let isPdfUploaded = false;

  /* --- AI & PDF Logic --- */
  const extractTextFromPDF = async (file) => {
    try {
      const arrayBuffer = await file.arrayBuffer();
      const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
      let text = '';
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const content = await page.getTextContent();
        const pageText = content.items.map(item => item.str).join(' ');
        text += pageText + '\\n';
      }
      return text;
    } catch (error) {
      console.error("PDF Extraction Error:", error);
      throw error;
    }
  };

  const analyzeDocumentWithGemini = async (text) => {
    const apiKeyInput = document.getElementById('gemini-api-key').value;
    if (!apiKeyInput) {
      throw new Error("Please enter a Gemini API Key to analyze the document.");
    }
    
    // We limit text length to avoid token limits for very large pdfs on the free tier, 
    // although 1.5-flash has a large context window, it's safe to limit for this demo.
    const truncatedText = text.substring(0, 40000); 

    const prompt = `Analyze the following document text and provide a structured JSON response exactly matching the schema below. 
Document Text:
"""
${truncatedText}
"""

Schema:
{
  "summary": "A 2-3 paragraph executive summary of the document.",
  "difficulty": "Beginner, Intermediate, or Expert",
  "readTime": "Estimated read time in minutes (e.g. '15 min')",
  "conceptCount": "Number of key concepts (e.g. '8')",
  "studyPlan": [
    { "day": "Day 1: Topic", "time": "2 hours", "tasks": ["Task 1", "Task 2"] }
  ],
  "beginnerNotes": "Markdown formatted notes simplifying the concepts for a beginner.",
  "quiz": [
    { "q": "Question text?", "options": ["Option 1", "Option 2", "Option 3", "Option 4"], "a": "Index of correct option (0-3 as an integer)" }
  ],
  "recommendations": [
    { "title": "A search query for a YouTube video about the topic", "desc": "Why watch this?" }
  ]
}
Return ONLY valid JSON without markdown wrapping.`;

    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKeyInput}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: "application/json"
        }
      })
    });

    if (!response.ok) {
      const errorData = await response.json();
      throw new Error(errorData.error?.message || "Failed to analyze document.");
    }

    const data = await response.json();
    const candidateText = data.candidates[0].content.parts[0].text;
    return JSON.parse(candidateText.replace(/```json\\n?|```\\n?/g, '').trim());
  };

  const renderAnalysis = (data) => {
    // 1. Summary
    const contentSummary = document.getElementById('content-summary');
    if (data.summary) {
      contentSummary.innerHTML = `<p class="mb-2">${data.summary.replace(/\\n\\n/g, '</p><p class="mb-2">')}</p>`;
    }
    
    document.getElementById('stat-concepts').textContent = data.conceptCount || "0";
    document.getElementById('stat-time').textContent = data.readTime || "10 min";
    document.getElementById('stat-diff').textContent = data.difficulty || "Beginner";

    // 2. Study Plan
    const contentPlan = document.getElementById('content-plan');
    if (data.studyPlan && Array.isArray(data.studyPlan)) {
      contentPlan.innerHTML = data.studyPlan.map((plan, i) => `
        <div class="relative ${i > 0 ? 'mt-8' : ''}">
          <div class="absolute w-3 h-3 ${i === 0 ? 'bg-blue-500 shadow-[0_0_10px_rgba(59,130,246,0.8)] -left-[7px]' : 'bg-gray-300 dark:bg-gray-600 -left-[31px]'} rounded-full top-1"></div>
          <h4 class="font-bold text-gray-900 dark:text-white text-lg">${plan.day}</h4>
          <p class="text-sm text-gray-600 dark:text-gray-400 mt-1 font-medium bg-gray-100 dark:bg-gray-800 inline-block px-2 py-0.5 rounded text-xs mb-2">Estimated: ${plan.time}</p>
          <ul class="list-disc pl-5 text-sm text-gray-700 dark:text-gray-300 space-y-1 mt-1">
            ${(plan.tasks || []).map(t => `<li>${t}</li>`).join('')}
          </ul>
        </div>
      `).join('');
    }

    // 3. Beginner Notes
    const contentNotes = document.getElementById('content-notes');
    if (data.beginnerNotes) {
      if (window.marked) {
        contentNotes.innerHTML = marked.parse(data.beginnerNotes);
      } else {
        contentNotes.innerHTML = `<pre class="whitespace-pre-wrap">${data.beginnerNotes}</pre>`;
      }
    }

    // 4. Quiz
    const contentQuiz = document.getElementById('content-quiz');
    if (data.quiz && Array.isArray(data.quiz)) {
      contentQuiz.innerHTML = data.quiz.map((item, index) => `
        <div class="quiz-item border border-gray-100 dark:border-dark-border p-4 rounded-xl">
          <p class="font-semibold text-gray-900 dark:text-gray-100 mb-3"><span class="text-brand-500 mr-1">${index + 1}.</span> ${item.q}</p>
          <div class="space-y-2">
            ${(item.options || []).map((opt, i) => `
              <div class="flex items-center gap-2 p-2 rounded border border-gray-100 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/50">
                <div class="w-4 h-4 rounded-full border border-gray-300 dark:border-gray-600"></div>
                <span class="text-sm text-gray-700 dark:text-gray-300">${opt}</span>
              </div>
            `).join('')}
          </div>
          <div class="answer-reveal hidden mt-3 p-3 bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-300 text-sm rounded-lg border border-green-100 dark:border-green-900/30">
            <span class="font-bold">Correct Answer:</span> ${item.options && item.options[item.a] ? item.options[item.a] : 'Unknown'}
          </div>
        </div>
      `).join('');
    }

    // 5. Recommendations
    const contentRecs = document.getElementById('content-recs');
    if (data.recommendations && Array.isArray(data.recommendations)) {
      contentRecs.innerHTML = data.recommendations.map(rec => `
        <div class="p-4 border border-gray-100 dark:border-dark-border rounded-xl hover:shadow-md transition-all cursor-pointer bg-white dark:bg-dark-surface group" onclick="window.open('https://www.youtube.com/results?search_query=${encodeURIComponent(rec.title)}', '_blank')">
          <div class="aspect-video bg-gray-200 dark:bg-gray-800 rounded-lg mb-3 relative overflow-hidden flex items-center justify-center">
            <div class="absolute inset-0 bg-black/40 flex items-center justify-center">
              <div class="w-10 h-10 bg-red-600 text-white rounded-full flex items-center justify-center text-sm shadow-lg group-hover:scale-110 transition-transform">
                <i class="fa-solid fa-play ml-1"></i>
              </div>
            </div>
          </div>
          <h4 class="font-bold text-gray-900 dark:text-white text-[15px] mb-1 line-clamp-2 leading-tight">${rec.title}</h4>
          <p class="text-[13px] text-gray-600 dark:text-gray-300 mb-2 line-clamp-2">${rec.desc}</p>
          <span class="text-xs text-brand-500 font-medium">Search on YouTube &rarr;</span>
        </div>
      `).join('');
    }
  };

  /* --- File Upload Logic --- */
  const handleFileUpload = async (file) => {
    if (!file) {
      alert("Please upload a valid file.");
      return;
    }
    
    const apiKeyInput = document.getElementById('gemini-api-key').value;
    if (!apiKeyInput) {
      alert("Please enter your Gemini API Key in the top right header to analyze documents.");
      return;
    }

    // Switch UI to Progress state
    uploadContent.classList.add('hidden');
    uploadProgress.classList.remove('hidden');
    uploadFilename.textContent = file.name;
    uploadBar.style.width = '0%';
    uploadPercent.textContent = '0%';
    
    // Create link to view PDF in case they want a new tab
    const objectUrl = URL.createObjectURL(file);
    activeFilename.innerHTML = `<a href="${objectUrl}" target="_blank" onclick="event.stopPropagation()" class="hover:underline text-brand-600 dark:text-brand-400" title="Click to open in new tab">${file.name}</a>`;
    
    // Embed the PDF in the newly created Document tab
    const pdfViewerFrame = document.getElementById('pdf-viewer-frame');
    if (pdfViewerFrame) {
      pdfViewerFrame.src = objectUrl;
    }

    try {
      uploadStatus.textContent = "Extracting text from PDF...";
      uploadBar.style.width = '30%';
      uploadPercent.textContent = '30%';
      
      const extractedText = await extractTextFromPDF(file);
      
      uploadStatus.textContent = "Generating study materials using AI...";
      uploadBar.style.width = '60%';
      uploadPercent.textContent = '60%';

      window.pdfTextContext = extractedText; // Store context for chat feature
      
      const aiData = await analyzeDocumentWithGemini(extractedText);

      uploadBar.style.width = '100%';
      uploadPercent.textContent = '100%';

      setTimeout(() => {
        // Finish Upload UI
        uploadProgress.classList.add('hidden');
        uploadSuccess.classList.remove('hidden');
        isPdfUploaded = true;
        
        // Enable Chat Input
        chatInput.disabled = false;
        btnSend.disabled = false;
        chatInput.focus();

        // Generate Dashboard
        dashboardEmpty.classList.add('hidden');
        dashboardContent.classList.remove('hidden');
        dashboardContent.classList.add('flex');
        
        renderAnalysis(aiData);

        // Add System Message to Chat
        addMessage("File successfully analyzed! I've populated your Analysis Dashboard. You can view the summary, study plans, and take the quiz. Ask me anything specific about the document!", false);

      }, 500);

    } catch (error) {
      console.error(error);
      alert("Error analyzing PDF: " + error.message);
      uploadProgress.classList.add('hidden');
      uploadContent.classList.remove('hidden');
      pdfUpload.value = '';
    }
  };

  // File input change
  pdfUpload.addEventListener('change', (e) => {
    if (e.target.files.length > 0) {
      handleFileUpload(e.target.files[0]);
    }
  });

  // Ensure entire upload zone is clickable
  uploadZone.addEventListener('click', (e) => {
    if (!isPdfUploaded && e.target !== pdfUpload && !e.target.closest('label')) {
      pdfUpload.click();
    }
  });

  // Drag and drop events
  uploadZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    if(!isPdfUploaded) uploadZone.classList.add('border-brand-500', 'bg-brand-50', 'dark:bg-brand-900/10');
  });

  uploadZone.addEventListener('dragleave', (e) => {
    e.preventDefault();
    uploadZone.classList.remove('border-brand-500', 'bg-brand-50', 'dark:bg-brand-900/10');
  });

  uploadZone.addEventListener('drop', (e) => {
    e.preventDefault();
    uploadZone.classList.remove('border-brand-500', 'bg-brand-50', 'dark:bg-brand-900/10');
    if(!isPdfUploaded && e.dataTransfer.files.length > 0) {
      handleFileUpload(e.dataTransfer.files[0]);
    }
  });

  // Paste Support
  document.addEventListener('paste', (e) => {
    if (!isPdfUploaded && e.clipboardData && e.clipboardData.files.length > 0) {
      const file = e.clipboardData.files[0];
      if (file) {
        handleFileUpload(file);
      }
    }
  });

  // Remove PDF
  btnRemovePdf.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    isPdfUploaded = false;
    pdfUpload.value = '';
    
    uploadSuccess.classList.add('hidden');
    uploadContent.classList.remove('hidden');
    
    chatInput.disabled = true;
    btnSend.disabled = true;
    
    dashboardContent.classList.add('hidden');
    dashboardContent.classList.remove('flex');
    dashboardEmpty.classList.remove('hidden');
    
    // Clear chat (keep welcome message)
    const messages = chatMessages.querySelectorAll('.chat-bubble-container');
    messages.forEach(msg => {
      // Don't remove the first welcome message (it doesn't have .chat-bubble-container class structure we add below, but let's just clear children and re-add welcome)
    });
    chatMessages.innerHTML = `
      <div class="flex gap-4">
        <div class="w-8 h-8 lg:w-10 lg:h-10 rounded-full bg-brand-100 dark:bg-brand-900/30 flex items-center justify-center flex-shrink-0 text-brand-600">
          <i class="fa-solid fa-robot"></i>
        </div>
        <div class="flex-1 space-y-2">
          <p class="font-medium text-sm text-gray-900 dark:text-gray-100">Study Assistant</p>
          <div class="text-[15px] leading-relaxed text-gray-700 dark:text-gray-300">
            Document removed. Upload a new file to begin another session!
          </div>
        </div>
      </div>
    `;
  });


  /* --- Chat Logic --- */
  const addMessage = (text, isUser = false) => {
    const msgDiv = document.createElement('div');
    msgDiv.className = 'flex gap-4 chat-bubble-container ' + (isUser ? 'flex-row-reverse' : '');
    
    const iconHtml = isUser 
      ? '<div class="w-8 h-8 lg:w-10 lg:h-10 rounded-full bg-gray-200 dark:bg-gray-700 flex items-center justify-center flex-shrink-0 text-gray-600 dark:text-gray-300"><i class="fa-solid fa-user"></i></div>'
      : '<div class="w-8 h-8 lg:w-10 lg:h-10 rounded-full bg-brand-100 dark:bg-brand-900/30 flex items-center justify-center flex-shrink-0 text-brand-600"><i class="fa-solid fa-robot"></i></div>';

    const senderName = isUser ? 'You' : 'Study Assistant';
    const alignClass = isUser ? 'text-right' : 'text-left';
    const bubbleClass = isUser 
      ? 'bg-brand-500 text-white rounded-2xl p-3 inline-block shadow-sm' 
      : 'text-[15px] leading-relaxed text-gray-700 dark:text-gray-300 pt-2';

    msgDiv.innerHTML = `
      ${iconHtml}
      <div class="flex-1 space-y-1 ${alignClass}">
        <p class="font-medium text-sm text-gray-900 dark:text-gray-100 ${isUser ? 'mr-1' : ''}">${senderName}</p>
        <div class="flex ${isUser ? 'justify-end' : 'justify-start'}">
          <div class="${bubbleClass}">${text}</div>
        </div>
      </div>
    `;
    
    chatMessages.appendChild(msgDiv);
    chatMessages.scrollTop = chatMessages.scrollHeight;
  };

  const showTypingIndicator = () => {
    const msgDiv = document.createElement('div');
    msgDiv.id = 'typing-indicator';
    msgDiv.className = 'flex gap-4 chat-bubble-container';
    msgDiv.innerHTML = `
      <div class="w-8 h-8 lg:w-10 lg:h-10 rounded-full bg-brand-100 dark:bg-brand-900/30 flex items-center justify-center flex-shrink-0 text-brand-600">
        <i class="fa-solid fa-robot"></i>
      </div>
      <div class="flex-1 space-y-2">
        <p class="font-medium text-sm text-gray-900 dark:text-gray-100">Study Assistant</p>
        <div class="flex gap-1 items-center pt-2 h-6">
          <div class="w-2 h-2 bg-brand-400 rounded-full typing-dot"></div>
          <div class="w-2 h-2 bg-brand-400 rounded-full typing-dot"></div>
          <div class="w-2 h-2 bg-brand-400 rounded-full typing-dot"></div>
        </div>
      </div>
    `;
    chatMessages.appendChild(msgDiv);
    chatMessages.scrollTop = chatMessages.scrollHeight;
  };

  const removeTypingIndicator = () => {
    const ind = document.getElementById('typing-indicator');
    if(ind) ind.remove();
  }

  chatInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      chatForm.dispatchEvent(new Event('submit'));
    }
  });

  chatForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const val = chatInput.value.trim();
    if (!val || !isPdfUploaded) return;

    const apiKeyInput = document.getElementById('gemini-api-key').value;
    if (!apiKeyInput) {
      alert("Please enter a Gemini API Key to use the chat feature.");
      return;
    }

    addMessage(val, true);
    chatInput.value = '';
    
    // Auto-resize reset
    chatInput.style.height = 'auto';

    // Call Gemini API for chat response
    showTypingIndicator();
    
    try {
      const prompt = `You are a helpful study assistant. Using the context of the following document text, answer the user's question.\\n\\nDocument Context:\\n${window.pdfTextContext ? window.pdfTextContext.substring(0, 30000) : "No document context available."}\\n\\nUser Question: ${val}`;
      
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKeyInput}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }]
        })
      });

      if (!response.ok) throw new Error("API response error");
      const data = await response.json();
      const answer = data.candidates[0].content.parts[0].text;
      
      removeTypingIndicator();
      addMessage(window.marked ? marked.parse(answer) : answer, false);

    } catch (err) {
      console.error(err);
      removeTypingIndicator();
      addMessage("Sorry, I encountered an error while trying to answer that. Please check your API key and connection.", false);
    }
  });

  // Auto-resize textarea
  chatInput.addEventListener('input', function() {
    this.style.height = 'auto';
    this.style.height = (this.scrollHeight) + 'px';
  });

  /* --- Tabs Logic --- */
  tabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      // Deactivate all
      tabBtns.forEach(b => {
        b.classList.remove('active', 'border-b-2', 'border-brand-500', 'text-brand-600', 'dark:text-brand-400');
        b.classList.add('text-gray-500');
      });
      tabPanes.forEach(p => p.classList.add('hidden'));

      // Activate clicked
      btn.classList.remove('text-gray-500');
      btn.classList.add('active', 'border-b-2', 'border-brand-500', 'text-brand-600', 'dark:text-brand-400');
      
      const targetId = btn.getAttribute('data-target');
      document.getElementById(targetId).classList.remove('hidden');
    });
  });

  /* --- Quiz Show Answers --- */
  toggleAnswers.addEventListener('change', (e) => {
    const show = e.target.checked;
    document.querySelectorAll('.answer-reveal').forEach(el => {
      if(show) el.classList.remove('hidden');
      else el.classList.add('hidden');
    });
  });

});
