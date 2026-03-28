const URL = "https://teachablemachine.withgoogle.com/models/3auNtQ3D6/";

let model, webcam, labelContainer, maxPredictions;
let isPlayingAlert = false;

// Web Audio API components
let audioCtx;
let oscillator;
let lfo;
let gainNode;

// Start the application
let lastAlertTime = 0;
const ALERT_COOLDOWN = 60000; // 60 segundos de espera entre emails para evitar enviar correos repetidos por segundo

async function init() {
    const startBtn = document.getElementById("start-btn");
    startBtn.disabled = true;
    startBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Cargando Modelo...';

    const modelURL = URL + "model.json";
    const metadataURL = URL + "metadata.json";

    try {
        // Load the model and metadata
        model = await tmImage.load(modelURL, metadataURL);
        maxPredictions = model.getTotalClasses();

        // Setup the webcam
        const flip = true; 
        webcam = new tmImage.Webcam(400, 400, flip); // width, height, flip
        
        // Request camera access
        await webcam.setup(); 
        await webcam.play();
        window.requestAnimationFrame(loop);

        // Update UI
        const webcamContainer = document.getElementById("webcam-container");
        webcamContainer.innerHTML = ''; // Remove placeholder
        webcamContainer.appendChild(webcam.canvas);
        
        startBtn.style.display = 'none';

        // Initialize Audio context on user interaction (init button click)
        if (!audioCtx) {
            audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        }

        // Setup label container for progress bars
        labelContainer = document.getElementById("label-container");
        labelContainer.innerHTML = ''; // Clear any existing text/comment nodes
        for (let i = 0; i < maxPredictions; i++) {
            const div = document.createElement("div");
            div.className = "label-item";
            
            const nameSpan = document.createElement("span");
            nameSpan.className = "class-name";
            
            const progressContainer = document.createElement("div");
            progressContainer.className = "label-progress";
            
            const progressBar = document.createElement("div");
            progressBar.className = "progress-bar";
            
            progressContainer.appendChild(progressBar);
            div.appendChild(nameSpan);
            div.appendChild(progressContainer);
            
            labelContainer.appendChild(div);
        }

        // Show status container
        const statusContainer = document.getElementById("status-container");
        statusContainer.classList.remove("hidden");
        statusContainer.classList.add("active");

    } catch (error) {
        console.error("Error accessing webcam or loading model:", error);
        startBtn.disabled = false;
        startBtn.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i> Error al Iniciar. Reintente.';
        alert("Por favor, asegúrese de otorgar permisos de cámara para que el sistema funcione.");
    }
}

async function loop() {
    webcam.update(); // update the webcam frame
    await predict();
    window.requestAnimationFrame(loop);
}

// Synthesize alarm sound using Web Audio API
function startAlertSound() {
    if (!audioCtx) return;
    if (audioCtx.state === 'suspended') audioCtx.resume();
    
    if (isPlayingAlert) return;
    isPlayingAlert = true;
    
    oscillator = audioCtx.createOscillator();
    lfo = audioCtx.createOscillator();
    gainNode = audioCtx.createGain();
    
    // Alarm tone
    oscillator.type = 'square';
    oscillator.frequency.value = 800;
    
    // Beep modulation (4 beeps per second)
    lfo.type = 'square';
    lfo.frequency.value = 4;
    
    // Connect nodes: LFO -> Gain amplitude -> Speaker
    lfo.connect(gainNode.gain);
    oscillator.connect(gainNode);
    gainNode.connect(audioCtx.destination);
    
    oscillator.start();
    lfo.start();
}

function stopAlertSound() {
    if (!isPlayingAlert) return;
    
    if (oscillator) {
        oscillator.stop();
        oscillator.disconnect();
    }
    if (lfo) {
        lfo.stop();
        lfo.disconnect();
    }
    if (gainNode) {
        gainNode.disconnect();
    }
    isPlayingAlert = false;
}

// Update UI state based on predictions
function setAlertState(isAlert) {
    const container = document.getElementById("status-container");
    const icon = document.getElementById("status-icon");
    const message = document.getElementById("status-message");

    if (isAlert) {
        if (!isPlayingAlert) {
            sendFormspreeAlert(); // Enviar correo en el cambio hacia Estado de Alarma
        }
        
        container.className = "status-container active state-alert";
        icon.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i>';
        message.innerText = "¡CUIDADO, SOMNOLENCIA DETECTADA!";
        startAlertSound();
    } else {
        container.className = "status-container active state-ok";
        icon.innerHTML = '<i class="fa-solid fa-face-smile"></i>';
        message.innerText = "Estado Normal: Ojos Abiertos";
        stopAlertSound();
    }
}

// Function to send the alert to Formspree endpoint
function sendFormspreeAlert() {
    const now = Date.now();
    // Validar si ha pasado el tiempo de gracia (1 minuto) desde el último email
    if (now - lastAlertTime < ALERT_COOLDOWN) {
        return; 
    }
    
    lastAlertTime = now;
    
    // Preparar el cuerpo de la petición
    const formData = new FormData();
    formData.append("Asunto", "🚨 Alerta Crítica: Somnolencia Detectada");
    formData.append("Mensaje", "El sistema ha detectado signos continuos de somnolencia (ojos cerrados) en el conductor activo. Alarma ejecutada.");
    formData.append("Fecha_y_Hora", new Date().toLocaleString());

    // Petición al endpoint HTTP
    fetch("https://formspree.io/f/xzdkdrak", {
        method: "POST",
        body: formData,
        headers: {
            'Accept': 'application/json'
        }
    }).then(response => {
        if(response.ok) {
            console.log("Notificación de somnolencia enviada exitosamente a través de Formspree.");
        } else {
            console.error("Error al enviar la alerta a Formspree.");
        }
    }).catch(error => {
        console.error("Fallo la petición a Formspree:", error);
    });
}

// Run predictions
async function predict() {
    try {
        // predict can take in an image, video or canvas html element
        const prediction = await model.predict(webcam.canvas);
        
        let drowsyProb = 0;
        let awakeProb = 0;

        for (let i = 0; i < maxPredictions; i++) {
            // Update progress bars
            const item = labelContainer.children[i];
            const className = prediction[i].className;
            const probValue = prediction[i].probability;
            const probPercent = (probValue * 100).toFixed(0);
            
            item.querySelector(".class-name").innerText = `${className}: ${probPercent}%`;
            
            const progressBar = item.querySelector(".progress-bar");
            progressBar.style.width = probPercent + "%";
            
            // Dynamically change color based on percentage
            if (probValue > 0.6) {
                progressBar.style.backgroundColor = className.toLowerCase().includes("cerrado") ? "var(--danger-light)" : "var(--success-light)";
            } else {
                progressBar.style.backgroundColor = "var(--primary-color)";
            }

            // Logic check
            if (className.toLowerCase().includes("cerrado")) {
                drowsyProb = probValue;
            } else if (className.toLowerCase().includes("abierto")) {
                awakeProb = probValue;
            }
        }

        // Evaluate conditions globally for the frame
        if (drowsyProb >= 0.60) {
            setAlertState(true);
        } else if (awakeProb >= 0.70) {
            setAlertState(false);
        }
    } catch (error) {
        console.error("Error running prediction:", error);
    }
}
