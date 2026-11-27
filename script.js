document.addEventListener('DOMContentLoaded', () => {
    // =========================================================
    // Elements
    // =========================================================
    const $ = id => document.getElementById(id);
    const searchInput = $('searchInput');
    const mapSearch = $('mapSearch');
    const folderTree = $('folderTree');
    const gridContainer = $('gridContainer');
    const currentFolderNameEl = $('currentFolderName');
    const folderStatsEl = $('folderStats');
    const cityOverlay = $('cityDetailOverlay');
    const cityContent = $('cityDetailContent');
    const closeOverlay = document.querySelector('.close-overlay');
    const mobileNavToggle = $('mobileNavToggle');
    const directoryPane = document.querySelector('.directory-pane');
    const receiptModal = $('receiptModal');
    const thermalReceipt = $('thermalReceipt');
    const closeReceiptBtn = document.querySelector('.close-receipt');
    const statsView = $('statsView');
    const cards = Array.from(document.querySelectorAll('.fragment-card'));

    // =========================================================
    // Helpers
    // =========================================================
    const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ESC[c]);
    // Lowercase, strip accents & punctuation: "Tezer Özlü" -> "tezer ozlu"
    const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
    const titleCase = s => String(s || '').replace(/(^|[\s(])([^\s(])/g, (m, p, c) => p + c.toUpperCase());
    const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
    const plural = (n, word) => `${n} ${word}${n !== 1 ? 's' : ''}`;
    const avgRating = list => list.reduce((sum, b) => sum + b.rating, 0) / list.length;
    const topEntries = (counts, limit) => [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit);

    function parseDate(s) {
        const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || '');
        return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
    }
    const monthKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const monthLabel = key => { const [y, m] = key.split('-'); return `${MONTHS[+m - 1]} ${y}`; };

    // "fiction (literary)" -> { parent: "fiction", sub: "literary" }
    function parseGenre(g) {
        const m = /^(.*?)\s*\((.+)\)\s*$/.exec(g || '');
        return m ? { parent: m[1].trim(), sub: m[2].trim() } : { parent: (g || '').trim(), sub: null };
    }

    // Matches "W. Somerset Maugham" with "Somerset Maugham", "Tezer Ozlu" with "Tezer Özlü"
    function sameWriter(a, b) {
        const na = norm(a), nb = norm(b);
        if (!na || !nb) return false;
        return na === nb || na.endsWith(' ' + nb) || nb.endsWith(' ' + na);
    }

    function shuffleArray(array) {
        for (let i = array.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [array[i], array[j]] = [array[j], array[i]];
        }
        return array;
    }

    // =========================================================
    // Book records (read once from the server-rendered cards)
    // =========================================================
    const RECENT_DAYS = 28;
    const today = new Date();
    const recentCutoff = new Date(today.getFullYear(), today.getMonth(), today.getDate() - RECENT_DAYS);
    const isRecent = b => !!b.date && b.date >= recentCutoff;

    // Co-authors are written "George Lakoff & Mark Johnson" in Airtable
    const splitAuthors = s => s.split(/\s*&\s*/).map(a => a.trim()).filter(Boolean);
    const authorNames = new Map(); // "mark johnson" -> "Mark Johnson"

    const books = cards.map(card => {
        const d = card.dataset;
        const h3 = card.querySelector('.card-header h3');
        const fromLine = card.querySelector('.meta-data p');
        const b = {
            card,
            title: d.title || '',
            authors: splitAuthors(d.author || ''),
            store: d.store || '',
            language: d.language || '',
            genre: (d.genre || '').trim(),
            read: d.read === 'true',
            rating: parseInt(d.rating, 10) || null,
            price: d.price === '' ? NaN : parseFloat(d.price),
            rawDate: d.date || '',
            date: parseDate(d.date),
            titleText: card.querySelector('.card-header h2').textContent.trim(),
            authorText: h3.textContent.trim(),
            storeText: d.store && fromLine ? fromLine.textContent.replace(/^\s*From:\s*/, '').trim() : '',
            langText: (card.querySelector('.lang-tag') || {}).textContent || titleCase(d.language || '')
        };
        const display = splitAuthors(b.authorText);
        b.authors.forEach((a, i) => { if (!authorNames.has(a)) authorNames.set(a, display[i] || titleCase(a)); });
        // Each co-author's name on the card links to their own writer page
        h3.innerHTML = b.authors.map(a => `<span class="author-link" data-author="${esc(a)}">${esc(authorNames.get(a))}</span>`).join(' &amp; ');
        b.searchText = norm([b.title, b.authorText, b.store, b.genre, b.language].join(' '));
        if (isRecent(b)) card.classList.add('is-new');
        return b;
    });

    // Shuffle the grid on every load
    shuffleArray(cards).forEach(card => gridContainer.appendChild(card));

    // Grid helpers: writer dossier banner (top) + empty state
    const dossier = document.createElement('section');
    dossier.className = 'writer-dossier';
    dossier.hidden = true;
    gridContainer.prepend(dossier);

    const emptyState = document.createElement('div');
    emptyState.className = 'grid-empty';
    emptyState.hidden = true;
    gridContainer.appendChild(emptyState);

    // =========================================================
    // Writers & quotes
    // =========================================================
    const writers = [
        { name: "Fernando Pessoa", img: "https://upload.wikimedia.org/wikipedia/commons/thumb/3/32/Pessoa_chapeu.jpg/500px-Pessoa_chapeu.jpg" },
        { name: "Clarice Lispector", img: "https://upload.wikimedia.org/wikipedia/commons/7/75/Clarice_Lispector_%28cropped%29.jpg" },
        { name: "Fyodor Dostoevsky", img: "https://upload.wikimedia.org/wikipedia/commons/thumb/7/78/Vasily_Perov_-_%D0%9F%D0%BE%D1%80%D1%82%D1%80%D0%B5%D1%82_%D0%A4.%D0%9C.%D0%94%D0%BE%D1%81%D1%82%D0%BE%D0%B5%D0%B2%D1%81%D0%BA%D0%BE%D0%B3%D0%BE_-_Google_Art_Project.jpg/500px-Vasily_Perov_-_%D0%9F%D0%BE%D1%80%D1%82%D1%80%D0%B5%D1%82_%D0%A4.%D0%9C.%D0%94%D0%BE%D1%81%D1%82%D0%BE%D0%B5%D0%B2%D1%81%D0%BA%D0%BE%D0%B3%D0%BE_-_Google_Art_Project.jpg" },
        { name: "Sylvia Plath", img: "https://upload.wikimedia.org/wikipedia/commons/d/d0/Sylvia_Plath.jpg" },
        { name: "Karl Ove Knausgaard", img: "https://upload.wikimedia.org/wikipedia/commons/thumb/4/44/Karl_Ove_Knausg%C3%A5rd_2024_in_M%C3%BCnchen_02.jpg/500px-Karl_Ove_Knausg%C3%A5rd_2024_in_M%C3%BCnchen_02.jpg" },
        { name: "Javier Marías", img: "https://upload.wikimedia.org/wikipedia/commons/thumb/8/89/Javier_Mar%C3%ADas_%28Feria_del_Libro_de_Madrid%2C_31_de_mayo_de_2008%29.jpg/500px-Javier_Mar%C3%ADas_%28Feria_del_Libro_de_Madrid%2C_31_de_mayo_de_2008%29.jpg" },
        { name: "Albert Camus", img: "https://upload.wikimedia.org/wikipedia/commons/thumb/0/08/Albert_Camus%2C_gagnant_de_prix_Nobel%2C_portrait_en_buste%2C_pos%C3%A9_au_bureau%2C_faisant_face_%C3%A0_gauche%2C_cigarette_de_tabagisme.jpg/500px-Albert_Camus%2C_gagnant_de_prix_Nobel%2C_portrait_en_buste%2C_pos%C3%A9_au_bureau%2C_faisant_face_%C3%A0_gauche%2C_cigarette_de_tabagisme.jpg" },
        { name: "Forough Farrokhzad", img: "https://upload.wikimedia.org/wikipedia/commons/thumb/7/71/Forough_Farrokhzad%2C_1960s.jpg/330px-Forough_Farrokhzad%2C_1960s.jpg" },
        { name: "Franz Kafka", img: "https://upload.wikimedia.org/wikipedia/commons/thumb/2/26/Franz_Kafka%2C_1923.jpg/500px-Franz_Kafka%2C_1923.jpg" },
        { name: "Natalia Ginzburg", img: "https://upload.wikimedia.org/wikipedia/commons/thumb/d/db/Natalia_Ginzburg_1956.jpg/500px-Natalia_Ginzburg_1956.jpg" },
        { name: "Hisham Matar", img: "https://upload.wikimedia.org/wikipedia/commons/thumb/9/98/Hisham_Matar%2C_author%2C_at_the_2024_National_Book_Awards_finalist_reading_2_%28cropped%29.jpg/500px-Hisham_Matar%2C_author%2C_at_the_2024_National_Book_Awards_finalist_reading_2_%28cropped%29.jpg" },
        { name: "Hermann Hesse", img: "https://upload.wikimedia.org/wikipedia/commons/thumb/d/da/Hermann_Hesse_2.jpg/500px-Hermann_Hesse_2.jpg" },
        { name: "Somerset Maugham", img: "https://upload.wikimedia.org/wikipedia/commons/thumb/6/65/Maugham_retouched.jpg/500px-Maugham_retouched.jpg" },
        { name: "Joan Didion", img: "https://upload.wikimedia.org/wikipedia/commons/thumb/8/86/Didion1970_%28cropped%29.jpg/500px-Didion1970_%28cropped%29.jpg" },
        { name: "James Baldwin", img: "https://upload.wikimedia.org/wikipedia/commons/thumb/f/f3/James_Baldwin_37_Allan_Warren_%28cropped%29.jpg/500px-James_Baldwin_37_Allan_Warren_%28cropped%29.jpg" },
        { name: "Marcel Proust", img: "https://upload.wikimedia.org/wikipedia/commons/thumb/e/ed/Otto_Wegener_Proust_vers_1895_bis.jpg/500px-Otto_Wegener_Proust_vers_1895_bis.jpg" },
        { name: "Tezer Ozlu", img: "https://upload.wikimedia.org/wikipedia/tr/c/c7/TezerOzlu.jpg" },
        { name: "Sadegh Hedayat", img: "https://upload.wikimedia.org/wikipedia/commons/2/24/Sadegh_Hedayat.jpg" },
        { name: "Wislawa Szymborska", img: "https://upload.wikimedia.org/wikipedia/commons/thumb/3/3a/Wis%C5%82awa_Szymborska_2009.10.23_%281%29.jpg/330px-Wis%C5%82awa_Szymborska_2009.10.23_%281%29.jpg" },
        { name: "Marina Tsvetaeva", img: "https://upload.wikimedia.org/wikipedia/commons/thumb/e/e2/%D0%9C%D0%B0%D1%80%D0%B8%D0%BD%D0%B0_%D0%A6%D0%B2%D0%B5%D1%82%D0%B0%D0%B5%D0%B2%D0%B0_%281925%29_%28cropped%29.jpg/500px-%D0%9C%D0%B0%D1%80%D0%B8%D0%BD%D0%B0_%D0%A6%D0%B2%D0%B5%D1%82%D0%B0%D0%B5%D0%B2%D0%B0_%281925%29_%28cropped%29.jpg" },
        { name: "Rainer Maria Rilke", img: "https://upload.wikimedia.org/wikipedia/commons/5/5d/Rainer_Maria_Rilke_1900.jpg" },
        { name: "Toni Morrison", img: "https://upload.wikimedia.org/wikipedia/commons/thumb/3/3a/Toni_Morrison.jpg/500px-Toni_Morrison.jpg" },
        { name: "Milan Kundera", img: "https://upload.wikimedia.org/wikipedia/commons/thumb/8/87/Milan_Kundera_redux.jpg/500px-Milan_Kundera_redux.jpg" },
        { name: "César Aira", img: "https://upload.wikimedia.org/wikipedia/commons/9/9e/Cesar_Aira_Wikipedia.jpg" },
        { name: "László Krasznahorkai", img: "https://upload.wikimedia.org/wikipedia/commons/thumb/1/1b/Krasznahorkai_L%C3%A1szl%C3%B3_%28D%C3%A9ri_Mikl%C3%B3s%29_%283x4_cropped%29.jpg/500px-Krasznahorkai_L%C3%A1szl%C3%B3_%28D%C3%A9ri_Mikl%C3%B3s%29_%283x4_cropped%29.jpg" },
        { name: "Salman Rushdie", img: "https://upload.wikimedia.org/wikipedia/commons/thumb/c/cb/Salman_Rushdie%2C_2024.jpg/500px-Salman_Rushdie%2C_2024.jpg" },
        { name: "Italo Svevo", img: "https://upload.wikimedia.org/wikipedia/commons/thumb/a/a0/ItaloSvevo.jpg/500px-ItaloSvevo.jpg" },
        { name: "José Saramago", img: "https://upload.wikimedia.org/wikipedia/commons/thumb/4/4b/1999-Saramago_a_Siena.jpg/500px-1999-Saramago_a_Siena.jpg" },
        { name: "Robert Walser", img: "https://upload.wikimedia.org/wikipedia/commons/thumb/3/31/Robert_Walser.jpg/500px-Robert_Walser.jpg" },
        { name: "Roland Barthes", img: "https://upload.wikimedia.org/wikipedia/commons/b/bf/Roland_Barthes_ca_1970.jpg" },
        { name: "Joseph Brodsky", img: "https://upload.wikimedia.org/wikipedia/commons/thumb/1/1c/Joseph_Brodsky_1988.jpg/500px-Joseph_Brodsky_1988.jpg" },
        { name: "Enrique Vila-Matas", img: "https://upload.wikimedia.org/wikipedia/commons/thumb/c/cb/Enrique_Vila-Matas_%28cropped%29.jpg/500px-Enrique_Vila-Matas_%28cropped%29.jpg" },
        { name: "Georgi Gospodinov", img: "https://upload.wikimedia.org/wikipedia/commons/thumb/b/b7/Georgi_Gospodinow_-_Buch_Wien_2025.JPG/500px-Georgi_Gospodinow_-_Buch_Wien_2025.JPG" },
        { name: "Louis-Ferdinand Céline", img: "https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/L.-F._C%C3%A9line_c_Meurisse_1932.jpg/500px-L.-F._C%C3%A9line_c_Meurisse_1932.jpg" },
        { name: "Thomas Bernhard", img: "https://upload.wikimedia.org/wikipedia/commons/2/20/Thomas_Bernhard_%281987%29.jpg" },
        { name: "Susan Sontag", img: "https://upload.wikimedia.org/wikipedia/commons/f/f2/Susan_Sontag_1979_%C2%A9Lynn_Gilbert_%28headshot%29.jpg" },
        { name: "Cesare Pavese", img: "https://upload.wikimedia.org/wikipedia/commons/thumb/f/f4/Cesare_Pavese_cropped.jpg/500px-Cesare_Pavese_cropped.jpg" },
        { name: "Witold Gombrowicz", img: "https://upload.wikimedia.org/wikipedia/commons/thumb/a/ae/Witold_Gombrowicz_by_Bohdan_Paczowski_-_detail.jpg/500px-Witold_Gombrowicz_by_Bohdan_Paczowski_-_detail.jpg" },
        { name: "Luigi Pirandello", img: "https://upload.wikimedia.org/wikipedia/commons/thumb/1/17/Luigi_Pirandello_1932.jpg/500px-Luigi_Pirandello_1932.jpg" },
        { name: "Julio Cortázar", img: "https://upload.wikimedia.org/wikipedia/commons/thumb/1/19/Cort%C3%A1zar.jpg/500px-Cort%C3%A1zar.jpg" },
        { name: "Charles Baudelaire", img: "https://upload.wikimedia.org/wikipedia/commons/thumb/1/16/%C3%89tienne_Carjat%2C_Portrait_of_Charles_Baudelaire%2C_circa_1862.jpg/500px-%C3%89tienne_Carjat%2C_Portrait_of_Charles_Baudelaire%2C_circa_1862.jpg" },
        { name: "Irvin Yalom", img: "https://upload.wikimedia.org/wikipedia/commons/thumb/9/9c/Yalom.jpg/500px-Yalom.jpg" },
        { name: "Amit Chaudhuri", img: "https://upload.wikimedia.org/wikipedia/commons/thumb/d/dc/Amit_Chaudhuri_-_Kolkata_2014-01-31_8218.JPG/500px-Amit_Chaudhuri_-_Kolkata_2014-01-31_8218.JPG" },
        { name: "Lyn Hejinian", img: "https://upload.wikimedia.org/wikipedia/commons/8/84/Lyn_Hejinian_%28cropped%29.jpg" }
    ];

    const quotes = [
        // Fyodor Dostoevsky
        { text: "What is hell? I maintain that it is the suffering of being unable to love.", author: "Fyodor Dostoevsky" },
        { text: "Pain and suffering are always inevitable for a large intelligence and a deep heart.", author: "Fyodor Dostoevsky" },
        // Karl Ove Knausgaard
        { text: "For an instant I thought of the days of my youth, and I breathed in the air, but I breathed in nothing but the wind.", author: "Karl Ove Knausgaard" },
        { text: "The only thing I have learned from life is that you have to endure it, never give up, and never let go.", author: "Karl Ove Knausgaard" },
        // Albert Camus
        { text: "In the depth of winter, I finally learned that within me there lay an invincible summer.", author: "Albert Camus" },
        { text: "There is only one really serious philosophical problem, and that is suicide.", author: "Albert Camus" },
        // W. Somerset Maugham
        { text: "It is an illusion that youth is happy, an illusion of those who have lost it.", author: "W. Somerset Maugham" },
        { text: "We are not the same persons this year as last; nor are those we love. It is a happy chance if we, changing, continue to love a changed person.", author: "W. Somerset Maugham" },
        // Marcel Proust
        { text: "The true paradises are the paradises that we have lost.", author: "Marcel Proust" },
        { text: "We do not receive wisdom, we must discover it for ourselves, after a journey through the wilderness which no one else can make for us.", author: "Marcel Proust" },
        // Sylvia Plath
        { text: "I took a deep breath and listened to the old brag of my heart: I am, I am, I am.", author: "Sylvia Plath" },
        { text: "Is there no way out of the mind?", author: "Sylvia Plath" },
        // Franz Kafka
        { text: "A book must be the axe for the frozen sea within us.", author: "Franz Kafka" },
        { text: "I have the true feeling of myself only when I am unbearably unhappy.", author: "Franz Kafka" },
        // Fernando Pessoa
        { text: "I am nothing. I'll never be anything. I couldn't want to be anything. Apart from that, I have in me all the dreams in the world.", author: "Fernando Pessoa" },
        { text: "To feel is to be distracted.", author: "Fernando Pessoa" },
        // Clarice Lispector
        { text: "I am so mysterious that I don't even understand myself.", author: "Clarice Lispector" },
        { text: "I write as if to save somebody's life. Probably my own.", author: "Clarice Lispector" },
        // Joan Didion
        { text: "We tell ourselves stories in order to live.", author: "Joan Didion" },
        { text: "I have already lost touch with a couple of people I used to be.", author: "Joan Didion" },
        // Hermann Hesse
        { text: "Art was a union of the father and mother worlds, of mind and blood.", author: "Hermann Hesse" },
        { text: "If you hate a person, you hate something in him that is part of yourself. What isn't part of ourselves doesn't disturb us.", author: "Hermann Hesse" },
        // James Baldwin
        { text: "Love takes off the masks that we fear we cannot live without and know we cannot live within.", author: "James Baldwin" },
        { text: "Not everything that is faced can be changed, but nothing can be changed until it is faced.", author: "James Baldwin" },
        // Tezer Özlü
        { text: "Life is not something to be lived, but something to be endured.", author: "Tezer Özlü" },
        { text: "I have always been a stranger to myself and to the world.", author: "Tezer Özlü" },
        // Hisham Matar
        { text: "Exile is a kind of death. It is a separation from the self, a loss of the familiar, a displacement that can never be fully repaired.", author: "Hisham Matar" },
        { text: "Memory is a fickle thing. It can be a source of comfort, but it can also be a source of pain. It can be a way of holding on to the past, but it can also be a way of being trapped by it.", author: "Hisham Matar" },
        // Javier Marías
        { text: "Life is a very bad novelist. It is chaotic and ludicrous.", author: "Javier Marías" },
        { text: "Listening is the most dangerous thing of all, listening means knowing.", author: "Javier Marías" },
        // Marina Tsvetaeva
        { text: "This sickness is incurable and it is called soul.", author: "Marina Tsvetaeva" },
        { text: "Wings are freedom only when they are wide open in flight. On one's back they are a heavy weight.", author: "Marina Tsvetaeva" },
        // Rainer Maria Rilke
        { text: "Let everything happen to you: beauty and terror. Just keep going. No feeling is final.", author: "Rainer Maria Rilke" },
        { text: "Perhaps all the dragons in our lives are princesses who are only waiting to see us act, just once, with beauty and courage.", author: "Rainer Maria Rilke" },
        // Toni Morrison
        { text: "If you surrendered to the air, you could ride it.", author: "Toni Morrison" },
        { text: "Freeing yourself was one thing, claiming ownership of that freed self was another.", author: "Toni Morrison" },
        // Milan Kundera
        { text: "The struggle of man against power is the struggle of memory against forgetting.", author: "Milan Kundera" },
        { text: "Anyone whose goal is 'something higher' must expect someday to suffer vertigo.", author: "Milan Kundera" },
        // Natalia Ginzburg
        { text: "We must always try to be better than we are.", author: "Natalia Ginzburg" },
        { text: "A writer must be attentive and solitary, like a solitary spy.", author: "Natalia Ginzburg" },
        // Sadegh Hedayat
        { text: "In life there are wounds that, like a leprosy, silently eat away and consume the soul.", author: "Sadegh Hedayat" },
        { text: "I am like a man who has suddenly been thrown into deep water and who struggles to save himself.", author: "Sadegh Hedayat" },
        // Wisława Szymborska
        { text: "Listen, how your heart beats in me.", author: "Wisława Szymborska" },
        { text: "There is no life that couldn't be immortal if only for a moment.", author: "Wisława Szymborska" },
        // Forough Farrokhzad
        { text: "I am cold, and I know that from the illusions of the red poppies I will gather nothing but a handful of dried leaves.", author: "Forough Farrokhzad" },
        { text: "I speak out of the deep of night, out of the deep of darkness.", author: "Forough Farrokhzad" },
        // Emily Dickinson
        { text: "I'm Nobody! Who are you?<br>Are you – Nobody – too?", author: "Emily Dickinson" },
        { text: "Because I could not stop for Death –<br>He kindly stopped for me –", author: "Emily Dickinson" },
        { text: "Hope is the thing with feathers<br>That perches in the soul.", author: "Emily Dickinson" },
        { text: "Interpretation is the revenge of the intellect upon art.", author: "Susan Sontag" },
        { text: "The birth of the reader must be at the cost of the death of the Author.", author: "Roland Barthes" },
        { text: "There are worse crimes than burning books. One of them is not reading them.", author: "Joseph Brodsky" },
        { text: "We do not remember days, we remember moments.", author: "Cesare Pavese" },
        { text: "A book is a version of the world. If you do not like it, ignore it; or offer your own version in return.", author: "Salman Rushdie" },
        { text: "If you can see, look. If you can look, observe.", author: "José Saramago" },
        { text: "Be always drunken. Nothing else matters.", author: "Charles Baudelaire" }
    ];

    // Floating writer portraits in the header (click -> their writer page)
    const titleContainerEl = document.querySelector('.title-container');
    shuffleArray([...writers]).slice(0, 2).forEach((writer, index) => {
        const authorKey = [...authorNames.keys()].find(a => sameWriter(authorNames.get(a), writer.name));
        const owned = authorKey ? books.filter(b => b.authors.includes(authorKey)) : [];
        const wrapper = document.createElement('div');
        wrapper.className = 'floating-writer-wrapper' + (owned.length ? ' clickable' : '');

        const img = document.createElement('img');
        img.className = 'floating-writer';
        img.src = writer.img;
        img.alt = writer.name;

        const tooltip = document.createElement('div');
        tooltip.className = 'writer-name-tooltip';
        tooltip.innerHTML = `<span class="wt-name">${esc(writer.name)}</span><span class="wt-meta">${plural(owned.length, 'book')}</span>`;

        wrapper.append(img, tooltip);
        wrapper.style.transform = `rotate(${(Math.random() * 20) - 10}deg)`;
        const sideOffset = -150 - Math.floor(Math.random() * 60);
        if (index === 0) wrapper.style.left = sideOffset + 'px';
        else wrapper.style.right = sideOffset + 'px';
        wrapper.style.top = (Math.floor(Math.random() * 80) - 20) + 'px';

        if (owned.length) {
            wrapper.addEventListener('click', () => {
                selectFolder('author', authorKey);
                document.querySelector('.system-container').scrollIntoView({ behavior: 'smooth' });
            });
        }
        titleContainerEl.appendChild(wrapper);
    });

    // =========================================================
    // Cities (map pins + "Acquisition Cities" stats)
    // To add a city: add an entry here. Stores are matched by the
    // city name after the comma in the Airtable "Store" field
    // ("Molasses Books, Brooklyn"), or via cityAliases below.
    // =========================================================
    const cityData = {
        'brooklyn': { coords: [40.6782, -73.9442], color: '#FFB7B2', icon: '🏢', name: 'Brooklyn' },
        'new york': { coords: [40.7831, -73.9712], color: '#FFDAC1', icon: '🗽', name: 'New York' },
        'toronto': { coords: [43.6532, -79.3832], color: '#B5EAD7', icon: '🗼', name: 'Toronto' },
        'vancouver': { coords: [49.2827, -123.1207], color: '#C7CEEA', icon: '🌲', name: 'Vancouver' },
        'calgary': { coords: [51.0447, -114.0719], color: '#FFD3B6', icon: '🤠', name: 'Calgary' },
        'london': { coords: [51.5074, -0.1278], color: '#C7CEEA', icon: '🏰', name: 'London' },
        'san francisco': { coords: [37.7749, -122.4194], color: '#FFDAC1', icon: '🌉', name: 'San Francisco' },
        'berkeley': { coords: [37.8715, -122.2730], color: '#FF9AA2', icon: '🎓', name: 'Berkeley' },
        'karachi': { coords: [24.8607, 67.0011], color: '#E2F0CB', icon: '🕌', name: 'Karachi' },
        'new haven': { coords: [41.3083, -72.9279], color: '#B5EAD7', icon: '🗝️', name: 'New Haven' },
        'austin': { coords: [30.2672, -97.7431], color: '#C7CEEA', icon: '🎸', name: 'Austin' },
        'paris': { coords: [48.8566, 2.3522], color: '#E0BBE4', icon: '🥐', name: 'Paris' },
        'lisbon': { coords: [38.7223, -9.1393], color: '#FFD3B6', icon: '🚋', name: 'Lisbon' }
    };
    const cityAliases = {
        'ny': 'new york', 'nyc': 'new york', 'manhattan': 'new york',
        'greenpoint': 'brooklyn',
        'sf': 'san francisco',
        'oakland': 'berkeley',
        'marylebone': 'london', 'marlyebone': 'london'
    };
    const ONLINE = /amazon|thriftbooks|\.com\b|barnes/;

    function getCity(store) {
        const s = (store || '').toLowerCase().trim();
        if (!s) return null;
        const parts = s.split(',').map(p => p.trim()).reverse();
        for (const p of parts) {
            if (cityData[p]) return p;
            if (cityAliases[p]) return cityAliases[p];
        }
        // e.g. "Berkeley Flea Market", "Church in Berkeley"
        return Object.keys(cityData).find(key => new RegExp(`\\b${key}\\b`).test(s)) || null;
    }
    books.forEach(b => { b.city = getCity(b.store); });

    function cityBucket(b) {
        if (b.city) return cityData[b.city].name;
        if (!b.store) return 'Unknown';
        return ONLINE.test(b.store) ? 'Online' : 'Elsewhere';
    }

    const unpinned = [...new Set(books.filter(b => b.store && !b.city && !ONLINE.test(b.store)).map(b => b.storeText))];
    if (unpinned.length) console.info('[map] Stores without a city pin (add to cityData/cityAliases):', unpinned);

    // =========================================================
    // Sidebar folders
    // =========================================================
    function countBy(fn) {
        const m = new Map();
        books.forEach(b => [].concat(fn(b)).forEach(k => { if (k) m.set(k, (m.get(k) || 0) + 1); }));
        return m;
    }
    const firstBook = (field, value) => books.find(b => b[field] === value);

    function treeItem(type, value, label, count, icon = '📁', extraClass = '') {
        const el = document.createElement('div');
        el.className = ('tree-item ' + extraClass).trim();
        el.dataset.type = type;
        el.dataset.value = value;
        el.dataset.label = label;
        el.innerHTML = `<span class="folder-icon">${icon}</span><span class="tree-label">${esc(label)}</span>` +
            (count != null ? `<span class="tree-count">${count}</span>` : '');
        return el;
    }

    function addTreeFilter(container, placeholder) {
        const input = document.createElement('input');
        input.type = 'search';
        input.className = 'tree-filter';
        input.placeholder = placeholder;
        input.addEventListener('input', () => filterTree(container, input.value));
        container.prepend(input);
        const empty = document.createElement('div');
        empty.className = 'tree-empty';
        empty.textContent = 'nothing in here.';
        empty.hidden = true;
        container.appendChild(empty);
    }

    function filterTree(container, q) {
        const nq = norm(q);
        let any = false;
        const groups = container.querySelectorAll('.genre-group');
        if (groups.length) {
            groups.forEach(g => {
                const parent = g.querySelector('.genre-parent');
                const parentHit = !nq || norm(parent.dataset.label).includes(nq);
                let subHit = false;
                g.querySelectorAll('.genre-sub').forEach(s => {
                    const hit = parentHit || norm(s.dataset.label).includes(nq);
                    s.hidden = !hit;
                    if (hit && nq && !parentHit) subHit = true;
                });
                g.hidden = !(parentHit || subHit);
                g.classList.toggle('has-match', subHit);
                if (!g.hidden) any = true;
            });
        } else {
            container.querySelectorAll('.tree-item').forEach(it => {
                const hit = !nq || norm(it.dataset.label).includes(nq);
                it.hidden = !hit;
                if (hit) any = true;
            });
        }
        container.querySelector('.tree-empty').hidden = any;
    }

    function buildFlatFolder(containerId, type, field, labelOf, filterPlaceholder) {
        const container = $(containerId);
        const counts = countBy(b => b[field]);
        [...counts.entries()]
            .map(([value, count]) => ({ value, count, label: labelOf(value) }))
            .sort((a, b) => a.label.localeCompare(b.label))
            .forEach(({ value, count, label }) => container.appendChild(treeItem(type, value, label, count)));
        if (filterPlaceholder) addTreeFilter(container, filterPlaceholder);
    }

    buildFlatFolder('languageFolders', 'language', 'language', v => firstBook('language', v).langText);
    buildFlatFolder('authorFolders', 'author', 'authors', v => authorNames.get(v), 'filter writers…');
    buildFlatFolder('storeFolders', 'store', 'store', v => firstBook('store', v).storeText || titleCase(v), 'filter bookstores…');

    // Genres: nested "Fiction > Literary" tree built from "fiction (literary)"
    (function buildGenreTree() {
        const container = $('genreFolders');
        const groups = new Map();
        books.forEach(b => {
            if (!b.genre) return;
            const { parent, sub } = parseGenre(b.genre);
            if (!groups.has(parent)) groups.set(parent, { count: 0, subs: new Map() });
            const g = groups.get(parent);
            g.count++;
            const s = g.subs.get(b.genre) || { label: sub ? titleCase(sub) : 'General', count: 0 };
            s.count++;
            g.subs.set(b.genre, s);
        });

        [...groups.entries()].sort((a, b) => b[1].count - a[1].count).forEach(([parent, g]) => {
            const groupEl = document.createElement('div');
            groupEl.className = 'genre-group';
            const parentEl = treeItem('genre', parent, titleCase(parent), g.count, '📁', 'genre-parent');
            const onlyGeneral = g.subs.size === 1 && g.subs.has(parent);
            if (!onlyGeneral) {
                const caret = document.createElement('span');
                caret.className = 'caret';
                caret.textContent = '▸';
                caret.title = 'Show subgenres';
                parentEl.prepend(caret);
            } else {
                parentEl.classList.add('no-subs');
            }
            groupEl.appendChild(parentEl);

            const subsEl = document.createElement('div');
            subsEl.className = 'genre-subs';
            if (!onlyGeneral) {
                [...g.subs.entries()]
                    .sort((a, b) => (a[1].label === 'General') - (b[1].label === 'General') || a[1].label.localeCompare(b[1].label))
                    .forEach(([full, s]) => subsEl.appendChild(treeItem('subgenre', full, s.label, s.count, '📄', 'genre-sub')));
            }
            groupEl.appendChild(subsEl);
            container.appendChild(groupEl);
        });
        addTreeFilter(container, 'filter genres…');
    })();

    $('recentCount').textContent = books.filter(isRecent).length;

    // =========================================================
    // Folder selection, views & shareable URLs
    // =========================================================
    let current = { type: 'all', value: '' };
    let currentView = 'grid';
    let currentSearch = '';
    const FOLDER_TYPES = ['recent', 'status', 'language', 'genre', 'subgenre', 'author', 'store', 'view', 'month'];

    function findItem(type, value) {
        return Array.from(folderTree.querySelectorAll('.tree-item'))
            .find(i => i.dataset.type === type && (i.dataset.value || '') === (value || ''));
    }

    function revealItem(item) {
        const group = item.closest('.folder-group');
        if (group && group.classList.contains('collapsed')) {
            group.classList.remove('collapsed');
            const icon = folderTree.querySelector(`.tree-section[data-target="${group.id}"] .collapse-icon`);
            if (icon) icon.textContent = '−';
        }
        const genreGroup = item.closest('.genre-group');
        if (genreGroup) genreGroup.classList.add('open');
    }

    function folderTitle(type, value, item) {
        if (type === 'all') return 'Books In My Collection';
        if (type === 'month') return `Bought in ${monthLabel(value)}`;
        if (type === 'subgenre') return titleCase(value);
        if (item) return item.dataset.label;
        return titleCase(value);
    }

    function selectFolder(type, value = '', { push = true } = {}) {
        current = { type, value };
        folderTree.querySelectorAll('.tree-item.active').forEach(i => i.classList.remove('active'));
        const item = findItem(type, value);
        if (item) {
            item.classList.add('active');
            revealItem(item);
        }
        currentFolderNameEl.textContent = folderTitle(type, value, item);
        closeDrawer();
        switchView(type === 'view' ? value : 'grid');
        if (push) pushHash(type, value);
    }

    function hashFor(type, value) {
        if (type === 'all') return '';
        return value ? `#${type}=${encodeURIComponent(value)}` : `#${type}`;
    }

    function pushHash(type, value) {
        const h = hashFor(type, value);
        if (h === location.hash) return;
        history.pushState(null, '', h || location.pathname + location.search);
    }

    function applyHash() {
        const raw = location.hash.slice(1);
        const i = raw.indexOf('=');
        const type = i < 0 ? raw : raw.slice(0, i);
        let value = '';
        try { value = i < 0 ? '' : decodeURIComponent(raw.slice(i + 1)); } catch (e) { /* malformed link */ }
        if (FOLDER_TYPES.includes(type)) selectFolder(type, value, { push: false });
        else selectFolder('all', '', { push: false });
    }

    const VIEWS = { grid: gridContainer, map: $('mapView'), stats: statsView };
    const RENDER = { grid: () => renderView(), map: () => initMap(), stats: () => renderStats() };

    function switchView(view) {
        currentView = VIEWS[view] ? view : 'grid';
        Object.entries(VIEWS).forEach(([name, el]) => el.classList.toggle('active-view', name === currentView));
        $('pullRandomBtn').hidden = currentView !== 'grid';
        RENDER[currentView]();
    }

    function matchesFolder(b) {
        const { type, value } = current;
        switch (type) {
            case 'recent': return isRecent(b);
            case 'status': return value === 'read' ? b.read : !b.read;
            case 'language': return b.language === value;
            case 'genre': return !!b.genre && parseGenre(b.genre).parent === value;
            case 'subgenre': return b.genre === value;
            case 'author': return b.authors.includes(value);
            case 'store': return b.store === value;
            case 'month': return !!b.date && monthKey(b.date) === value;
            default: return true;
        }
    }

    function renderView() {
        const visible = books.filter(b => matchesFolder(b) && (!currentSearch || b.searchText.includes(currentSearch)));
        const visibleSet = new Set(visible);
        books.forEach(b => {
            b.card.style.display = visibleSet.has(b) ? 'flex' : 'none';
            b.card.style.order = '';
        });

        // Date-based folders read newest first; everything else stays shuffled
        if (current.type === 'recent' || current.type === 'month') {
            visible.sort((a, b) => b.date - a.date).forEach((b, i) => { b.card.style.order = i; });
        }

        const n = visible.length;
        folderStatsEl.textContent = plural(n, 'item');
        renderDossier();

        emptyState.hidden = n > 0;
        if (!n) {
            emptyState.innerHTML = current.type === 'recent' && !currentSearch
                ? `<strong>Nothing new in the last four weeks.</strong><span>The pile is resting. Go to a bookstore.</span>`
                : `<strong>No books found.</strong><span>Try another folder or search.</span>`;
        }
    }

    // Writer page: a dossier banner at the top of any WRITER folder
    function renderDossier() {
        const owned = current.type === 'author' ? books.filter(b => b.authors.includes(current.value)) : [];
        if (!owned.length) { dossier.hidden = true; return; }

        const name = authorNames.get(current.value);
        const writer = writers.find(w => sameWriter(w.name, name));
        const theirQuotes = quotes.filter(q => sameWriter(q.author, name));
        const quote = theirQuotes[Math.floor(Math.random() * theirQuotes.length)];
        const dates = owned.map(b => b.date).filter(Boolean).sort((a, b) => a - b);
        const rated = owned.filter(b => b.rating);
        const avg = rated.length ? avgRating(rated) : null;
        const langs = [...new Set(owned.map(b => b.langText).filter(Boolean))];
        const [topStore] = topEntries(countBy(b => owned.includes(b) ? b.storeText : null), 1);
        const initials = name.split(/\s+/).map(w => w[0]).slice(0, 2).join('');

        const facts = [
            ['In the archive', plural(owned.length, 'book')],
            dates.length ? ['On the shelf since', dates[0].getFullYear()] : null,
            avg ? ['Avg rating', `${avg.toFixed(1)}★`] : null,
            langs.length ? ['Written in', langs.join(', ')] : null,
            topStore ? ['Mostly found at', topStore[0]] : null
        ].filter(Boolean);

        dossier.innerHTML = `
            ${writer
                ? `<img class="dossier-portrait" src="${esc(writer.img)}" alt="${esc(name)}">`
                : `<div class="dossier-portrait dossier-initials" aria-hidden="true">${esc(initials)}</div>`}
            <div class="dossier-body">
                <div class="dossier-kicker">WRITER FILE</div>
                <h2>${esc(name)}</h2>
                <dl class="dossier-facts">
                    ${facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}
                </dl>
                ${quote ? `<blockquote class="dossier-quote">“${quote.text}”</blockquote>` : ''}
            </div>`;
        dossier.hidden = false;
    }

    // =========================================================
    // Map
    // =========================================================
    let map = null;
    const markers = [];

    function stampHTML(city) {
        return `
            <div class="city-doodle-icon" style="background-color: ${city.color};">
                <div class="city-doodle-emoji">${city.icon}</div>
                <div class="city-doodle-name">${esc(city.name.substring(0, 8))}</div>
            </div>`;
    }

    // Keyless Esri light-gray canvas: used when no CARTO key is set, or CARTO refuses us
    const esriLayer = () => L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', {
        attribution: 'Tiles © Esri',
        maxZoom: 16
    });

    function addBaseLayer() {
        const key = (document.querySelector('meta[name="carto-key"]') || {}).content;
        if (!key) return esriLayer().addTo(map);

        // CARTO keys are domain-restricted and checked via the Referer header, so make sure
        // one is sent even if the browser/extension defaults to stripping it.
        const carto = L.tileLayer(`https://basemaps.cartocdn.com/rastertiles/voyager_nolabels/{z}/{x}/{y}{r}.png?key=${encodeURIComponent(key)}`, {
            attribution: '© OpenStreetMap contributors © CARTO',
            maxNativeZoom: 18,
            maxZoom: 20,
            referrerPolicy: 'strict-origin-when-cross-origin'
        }).addTo(map);

        let loaded = 0, failed = 0;
        carto.on('tileload', () => { loaded++; });
        carto.on('tileerror', () => {
            failed++;
            if (failed >= 3 && loaded === 0 && map.hasLayer(carto)) {
                console.warn('[map] CARTO refused the tiles (key not authorized for this domain, or Referer stripped). Falling back to Esri.');
                map.removeLayer(carto);
                esriLayer().addTo(map);
            }
        });
    }

    function initMap() {
        if (!map) {
            map = L.map('map', { zoomControl: false }).setView([35, -40], 3);
            addBaseLayer();
            for (const key in cityData) {
                const city = cityData[key];
                const icon = L.divIcon({
                    className: 'city-doodle-marker',
                    html: stampHTML(city),
                    iconSize: [50, 60],
                    iconAnchor: [25, 30]
                });
                const marker = L.marker(city.coords, { icon, title: city.name }).addTo(map);
                marker.on('click', () => showCityDetail(key));
                markers.push({ key, marker, name: city.name });
            }
        }
        setTimeout(() => map.invalidateSize(), 100);
    }

    function showCityDetail(cityKey) {
        const city = cityData[cityKey];
        const inCity = books.filter(b => b.city === cityKey);
        const stores = topEntries(countBy(b => b.city === cityKey ? b.store : null));
        cityContent.innerHTML = `
            <h2 class="city-title">${esc(city.name)}</h2>
            <p class="city-summary">${plural(inCity.length, 'book')} from ${plural(stores.length, 'place')}</p>
            <div class="stamps-container">${stores.map(([store, n]) =>
                `<button type="button" class="bookstore-stamp" data-store="${esc(store)}">${esc(firstBook('store', store).storeText)} <span class="stamp-count">×${n}</span></button>`
            ).join('')}</div>`;
        cityOverlay.classList.add('active');
    }

    cityContent.addEventListener('click', e => {
        const stamp = e.target.closest('.bookstore-stamp');
        if (!stamp) return;
        closeCity();
        selectFolder('store', stamp.dataset.store);
    });

    // =========================================================
    // Disk Utility (stats)
    // =========================================================
    // entries: [label, count, folderValue?]; with `type`, rows link to that folder
    function barRows(entries, type = null) {
        const max = Math.max(1, ...entries.map(e => e[1]));
        return entries.map(([label, val, value]) => {
            const width = (val / max) * 100;
            const attrs = type ? ` data-type="${type}" data-value="${esc(value ?? label)}" tabindex="0"` : '';
            return `<div class="stat-row${type ? ' clickable' : ''}"${attrs}>
                <div class="stat-label"><span>${esc(label)}</span><span>${val}</span></div>
                <div class="stat-bar-bg"><div class="stat-bar-fill" style="width: ${width}%"></div></div>
            </div>`;
        }).join('');
    }

    function renderHeatmap() {
        const el = $('heatmapChart');
        const dated = books.filter(b => b.date);
        if (!dated.length) { el.innerHTML = '<p class="stats-note">No purchase dates yet.</p>'; return; }
        const counts = countBy(b => b.date ? monthKey(b.date) : null);
        const priced = books.filter(b => Number.isFinite(b.price));
        const spentMonth = new Map(), spentYear = new Map();
        priced.forEach(b => {
            if (!b.date) return;
            const k = monthKey(b.date), y = b.date.getFullYear();
            spentMonth.set(k, (spentMonth.get(k) || 0) + b.price);
            spentYear.set(y, (spentYear.get(y) || 0) + b.price);
        });
        const first = dated.reduce((a, b) => (b.date < a.date ? b : a)).date;
        const minY = first.getFullYear(), maxY = today.getFullYear();
        const max = Math.max(...counts.values());
        const level = c => c === 0 ? 0 : Math.min(4, Math.ceil((c / max) * 4));
        const nowKey = monthKey(today);
        const firstKey = monthKey(first);

        // Grid: one row per year, one compact square per month
        let grid = `<div class="heatmap"><div></div>${MONTHS.map(m => `<div class="heat-head">${m[0]}</div>`).join('')}<div class="heat-head">Σ</div><div class="heat-head">$</div>`;
        for (let y = maxY; y >= minY; y--) {
            let total = 0;
            grid += `<div class="heat-year">${y}</div>`;
            for (let m = 1; m <= 12; m++) {
                const key = `${y}-${String(m).padStart(2, '0')}`;
                const c = counts.get(key) || 0;
                total += c;
                if (key > nowKey || key < firstKey) { grid += `<div class="heat-cell off"></div>`; continue; }
                const spent = spentMonth.has(key) ? money.format(spentMonth.get(key)) : '';
                const tipAttrs = `data-tip-month="${monthLabel(key)}" data-tip-books="${plural(c, 'book')}" data-tip-spent="${spent}"`;
                const aria = `${monthLabel(key)}: ${plural(c, 'book')}${spent ? `, ${spent}` : ''}`;
                grid += c
                    ? `<button type="button" class="heat-cell l${level(c)}" data-month="${key}" ${tipAttrs} aria-label="${aria}"></button>`
                    : `<div class="heat-cell l0" ${tipAttrs}></div>`;
            }
            grid += `<div class="heat-total">${total}</div><div class="heat-spend">${spentYear.has(y) ? money.format(spentYear.get(y)) : ''}</div>`;
        }
        grid += '</div>';

        // Side facts: busiest month, this year, monthly pace, longest dry spell
        let months = 0, dry = 0, longestDry = 0, dryEnd = null;
        for (let d = new Date(first.getFullYear(), first.getMonth(), 1); monthKey(d) <= nowKey; d.setMonth(d.getMonth() + 1)) {
            months++;
            if (counts.get(monthKey(d))) { dry = 0; continue; }
            dry++;
            if (dry > longestDry) { longestDry = dry; dryEnd = monthKey(d); }
        }
        const [busiest] = topEntries(counts, 1);
        const thisYear = dated.filter(b => b.date.getFullYear() === maxY).length;
        const facts = [
            ['Busiest month', `${monthLabel(busiest[0])} · ${busiest[1]}`],
            [`So far in ${maxY}`, `${plural(thisYear, 'book')}${spentYear.has(maxY) ? ` · ${money.format(spentYear.get(maxY))}` : ''}`],
            ['Monthly pace', `${(dated.length / months).toFixed(1)} books`],
            longestDry ? ['Longest dry spell', `${plural(longestDry, 'month')}${longestDry > 1 ? ` (to ${monthLabel(dryEnd)})` : ''}`] : null
        ].filter(Boolean);
        const moneyFacts = [];
        if (priced.length) {
            const total = priced.reduce((sum, b) => sum + b.price, 0);
            const priciest = priced.reduce((a, b) => (b.price > a.price ? b : a));
            moneyFacts.push(
                ['Spent in total', `${money.format(total)} on ${priced.length} books`],
                ['Per book', `${money.format(total / priced.length)} on average`],
                ['Priciest', `${money.format(priciest.price)} <em>${esc(priciest.titleText)}</em>`]
            );
        }

        el.innerHTML = `<div class="heat-wrap">
            ${grid}
            <div class="heat-tip" hidden></div>
            <div class="heat-side">
                <dl class="heat-facts">
                    ${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}
                    ${moneyFacts.map(([k, v]) => `<div class="money"><dt>${k}</dt><dd>${v}</dd></div>`).join('')}
                </dl>
                <div class="heat-legend">less <i class="heat-cell l0"></i><i class="heat-cell l1"></i><i class="heat-cell l2"></i><i class="heat-cell l3"></i><i class="heat-cell l4"></i> more</div>
                <p class="stats-note">${canHover ? 'Hover a square for details, click it to see what came home that month.' : 'Tap a square for details.'}</p>
            </div>
        </div>`;
    }

    function renderRatings() {
        const rated = books.filter(b => b.rating);
        const el = $('ratingChart');
        if (!rated.length) { el.innerHTML = '<p class="stats-note">Nothing rated yet.</p>'; return; }
        const rows = [5, 4, 3, 2, 1].map(r => ['★'.repeat(r) + '☆'.repeat(5 - r), rated.filter(b => b.rating === r).length]);
        el.innerHTML = barRows(rows) + `<p class="stats-note">${rated.length} rated, averaging ${avgRating(rated).toFixed(1)}★.</p>`;
    }

    function renderStats() {
        renderHeatmap();
        renderRatings();

        $('locationChart').innerHTML = barRows(topEntries(countBy(cityBucket), 8));
        $('langChart').innerHTML = barRows(
            topEntries(countBy(b => b.language), 6).map(([v, n]) => [firstBook('language', v).langText, n, v]),
            'language');
        $('writerChart').innerHTML = barRows(
            topEntries(countBy(b => b.authors), 6).map(([v, n]) => [authorNames.get(v), n, v]),
            'author');
        const read = books.filter(b => b.read).length;
        $('readChart').innerHTML = barRows([['Read', read], ['Unread', books.length - read]]);
    }

    // Acquisition Log tooltip: hover on desktop; on touch screens a tap pins it with a "See books" button
    const canHover = window.matchMedia('(hover: hover)').matches;
    const HEAT_CELL = '.heatmap .heat-cell[data-tip-month]';

    function showHeatTip(cell, pinned = false) {
        const wrap = cell.closest('.heat-wrap');
        const tip = wrap.querySelector('.heat-tip');
        const d = cell.dataset;
        tip.innerHTML = `<span class="heat-tip-month">${esc(d.tipMonth)}</span>` +
            `<span class="heat-tip-body">${esc(d.tipBooks)}${d.tipSpent ? ` · ${esc(d.tipSpent)}` : ''}</span>` +
            (pinned && d.month ? `<button type="button" class="heat-tip-open" data-month="${d.month}">See books →</button>` : '');
        tip.classList.toggle('pinned', pinned);
        tip.hidden = false;
        wrap.querySelectorAll('.heat-cell.selected').forEach(c => c.classList.remove('selected'));
        if (pinned) cell.classList.add('selected');

        // Centre above the cell, but keep the label inside the card on narrow screens
        const c = cell.getBoundingClientRect(), w = wrap.getBoundingClientRect();
        const half = tip.offsetWidth / 2;
        const x = Math.min(Math.max(c.left - w.left + c.width / 2, half), w.width - half);
        tip.style.left = `${x}px`;
        tip.style.top = `${c.top - w.top}px`;
    }
    function hideHeatTip() {
        const tip = statsView.querySelector('.heat-tip');
        if (!tip) return;
        tip.hidden = true;
        tip.classList.remove('pinned');
        statsView.querySelectorAll('.heat-cell.selected').forEach(c => c.classList.remove('selected'));
    }
    if (canHover) {
        ['mouseover', 'focusin'].forEach(evt => statsView.addEventListener(evt, e => {
            const cell = e.target.closest(HEAT_CELL);
            if (cell) showHeatTip(cell);
        }));
        ['mouseout', 'focusout'].forEach(evt => statsView.addEventListener(evt, e => {
            if (e.target.closest(HEAT_CELL)) hideHeatTip();
        }));
    }

    const openStatRow = target => {
        const row = target.closest('.stat-row.clickable');
        if (row) selectFolder(row.dataset.type, row.dataset.value);
    };
    statsView.addEventListener('click', e => {
        const open = e.target.closest('.heat-tip-open');
        if (open) return selectFolder('month', open.dataset.month);
        const cell = e.target.closest(HEAT_CELL);
        if (cell && canHover) {
            if (cell.dataset.month) selectFolder('month', cell.dataset.month);
        } else if (cell) {
            showHeatTip(cell, true);
        } else {
            hideHeatTip();
            openStatRow(e.target);
        }
    });
    // Rows are divs (not buttons), so wire up Enter for keyboard users
    statsView.addEventListener('keydown', e => { if (e.key === 'Enter') openStatRow(e.target); });

    // =========================================================
    // Thermal receipt
    // =========================================================
    function getReceiptExtras() {
        const randomQuote = quotes[Math.floor(Math.random() * quotes.length)];
        const pool = [
            `<div class="receipt-ascii">
    /\\_/\\
    ( o.o )
    > ^ <</div>`,
            `<div class="receipt-void-id">VOID_ID: ${Math.random().toString(16).substring(2, 15).toUpperCase()}</div>`,
            `<div class="receipt-quote">
                "${randomQuote.text}"<br>
                <span class="receipt-quote-author">— ${randomQuote.author}</span>
            </div>`
        ];
        return shuffleArray(pool).slice(0, Math.floor(Math.random() * 2) + 3).join('');
    }

    function showThermalReceipt(b) {
        const price = Number.isFinite(b.price) ? `$${b.price.toFixed(2)}` : '$0.00';
        thermalReceipt.innerHTML = `
            <div class="receipt-header">
                <h4>V:\\ARCHIVES</h4>
                <p>${esc((b.storeText || 'Unknown Source').toUpperCase())}</p>
            </div>
            <div class="receipt-body">
                <div class="receipt-row">
                    <span>DATE: ${esc(b.rawDate)}</span>
                    <span>#${Math.floor(Math.random() * 90000) + 10000}</span>
                </div>
                <div class="receipt-divider"></div>
                <div class="receipt-row"><span>TITLE:</span></div>
                <div style="font-weight: bold; margin-bottom: 10px; line-height: 1.2;">${esc(b.titleText.toUpperCase())}</div>
                <div class="receipt-row">
                    <span>WRITER:</span>
                    <span>${esc(b.authorText.toUpperCase())}</span>
                </div>
                <div class="receipt-divider"></div>
                <div class="receipt-total">
                    <span>TOTAL</span>
                    <span>${price}</span>
                </div>
                <div class="receipt-extras">${getReceiptExtras()}</div>
                <div class="receipt-footer"><p>ALL SALES ARE AS FINAL AS DEATH.</p></div>
            </div>`;
        receiptModal.style.display = 'flex';
    }

    // =========================================================
    // Pull a random book
    // =========================================================
    function pullRandom() {
        // Draw from the current folder when browsing the grid, otherwise from everything
        const visible = currentView === 'grid' ? books.filter(b => b.card.style.display !== 'none') : [];
        const pool = visible.length ? visible : books;
        showThermalReceipt(pool[Math.floor(Math.random() * pool.length)]);
    }

    // =========================================================
    // Listeners
    // =========================================================
    function closeDrawer() {
        if (!directoryPane.classList.contains('drawer-open')) return;
        directoryPane.classList.remove('drawer-open');
        const iconAlt = mobileNavToggle && mobileNavToggle.querySelector('.nav-icon-alt');
        if (iconAlt) iconAlt.textContent = '📖';
    }

    if (mobileNavToggle) {
        mobileNavToggle.onclick = e => {
            e.stopPropagation();
            directoryPane.classList.toggle('drawer-open');
            mobileNavToggle.querySelector('.nav-icon-alt').textContent =
                directoryPane.classList.contains('drawer-open') ? '✖' : '📖';
        };
    }

    folderTree.addEventListener('click', e => {
        const caret = e.target.closest('.caret');
        if (caret) {
            e.stopPropagation();
            caret.closest('.genre-group').classList.toggle('open');
            return;
        }
        const item = e.target.closest('.tree-item');
        if (item) selectFolder(item.dataset.type, item.dataset.value || '');
    });

    document.querySelectorAll('.tree-section.collapsible').forEach(section => {
        section.addEventListener('click', () => {
            const group = $(section.dataset.target);
            group.classList.toggle('collapsed');
            section.querySelector('.collapse-icon').textContent = group.classList.contains('collapsed') ? '+' : '−';
        });
    });

    gridContainer.addEventListener('click', e => {
        const card = e.target.closest('.fragment-card');
        if (!card) return;
        const book = books.find(b => b.card === card);
        if (e.target.closest('.view-receipt-btn')) return showThermalReceipt(book);
        const author = e.target.closest('.author-link');
        if (author && !(current.type === 'author' && current.value === author.dataset.author)) selectFolder('author', author.dataset.author);
    });

    const closeReceipt = () => { receiptModal.style.display = 'none'; };
    const closeCity = () => cityOverlay.classList.remove('active');
    receiptModal.addEventListener('click', e => { if (e.target === receiptModal) closeReceipt(); });
    closeReceiptBtn.addEventListener('click', closeReceipt);
    closeOverlay.addEventListener('click', closeCity);
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape') { closeReceipt(); closeCity(); }
    });

    window.addEventListener('click', e => {
        if (cityOverlay.classList.contains('active') &&
            !cityOverlay.contains(e.target) &&
            !e.target.closest('.city-doodle-marker')) {
            closeCity();
        }
        if (window.innerWidth <= 900 &&
            !directoryPane.contains(e.target) &&
            !mobileNavToggle.contains(e.target)) {
            closeDrawer();
        }
    });

    mapSearch.addEventListener('input', e => {
        const q = e.target.value.toLowerCase().trim();
        if (!q || !map) return;
        let key = (markers.find(m => m.name.toLowerCase().includes(q) || m.key.includes(q)) || {}).key;
        if (!key) key = (books.find(b => b.city && b.store.includes(q)) || {}).city;
        if (!key) return;
        const found = markers.find(m => m.key === key);
        map.flyTo(found.marker.getLatLng(), 10);
        showCityDetail(key);
    });

    searchInput.addEventListener('input', e => {
        currentSearch = norm(e.target.value);
        if (currentSearch && (current.type !== 'all' || currentView !== 'grid')) selectFolder('all');
        else renderView();
    });

    $('pullRandomBtn').addEventListener('click', pullRandom);

    const copyBtn = $('copyLinkBtn');
    copyBtn.addEventListener('click', async () => {
        try {
            await navigator.clipboard.writeText(location.href);
            copyBtn.textContent = '✓ Copied';
        } catch (err) {
            copyBtn.textContent = '✗ Copy failed';
        }
        setTimeout(() => { copyBtn.textContent = '⧉ Link'; }, 1500);
    });

    window.addEventListener('popstate', applyHash);

    // Initial state (honours shared links like #genre=poetry)
    applyHash();
});
