// src/services/firebase.js
import { initializeApp } from "firebase/app";
import { getDatabase } from "firebase/database";

const firebaseConfig = {
  apiKey: "AIzaSyBrX3BQ1PZ1DQ8YwrTEfq-x1jGZeSC_Bh0",
  authDomain: "projeto-senai-3d6bb.firebaseapp.com",
  databaseURL: "https://projeto-senai-3d6bb-default-rtdb.firebaseio.com",
  projectId: "projeto-senai-3d6bb",
  storageBucket: "projeto-senai-3d6bb.firebasestorage.app",
  messagingSenderId: "1086228142420",
  appId: "1:1086228142420:web:a826429f6024b430e5d0c1"
};


// Inicializa o Firebase
const app = initializeApp(firebaseConfig);

// Exporta o banco de dados para usarmos nas telas
export const db = getDatabase(app);