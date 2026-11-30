"use client"; 

import React, { useState, useEffect  } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { submitGateForm, submitVerificationForm } from "@/features/auth/actions";
import { ChevronDown, Loader2 } from "lucide-react";

export default function GatePage() {
  const router = useRouter();
  const [step, setStep] = useState(1); 
  
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [idNumber, setIdNumber] = useState("");
  const [idType, setIdType] = useState("NIN");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    window.history.pushState(null, "", window.location.href);
    const handlePopState = () => {
      document.cookie = "gate_token=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;";
      setStep(1);
      setIdNumber("");
      setIdType("NIN");
      setError("");
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const validateStep1 = () => {
    // 1. Check for empty fields first
    if (!username.trim() || !email.trim() || !idNumber.trim()) {
      return "Please fill in all fields.";
    }

    // 2. Username validation
    if (username.length < 4) {
      return "Username must be at least 4 characters long.";
    }
    if (!/\d/.test(username)) {
      return "Username must contain at least one number.";
    }

    // 3. Email validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return "Please enter a valid email address.";
    }

    // 4. ID validation
    if (idNumber.length < 6) {
      return "ID must be at least 6 characters long.";
    }
    if (!/[a-zA-Z]/.test(idNumber) || !/\d/.test(idNumber)) {
      return "ID must contain both letters and numbers.";
    }

    return null; 
  };

  const handleStep1 = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    const validationError = validateStep1();
    if (validationError) {
      // Using your exact requested message for all errors
      setError("Your details weren't recognized. Try Again."); 
      return;
    }

    setLoading(true);

    const result = await submitGateForm(username, email, idNumber);
    
    if (result?.error) {
      setError(result.error);
      setLoading(false);
    } else {
      setStep(2);
      setIdNumber(""); 
      setLoading(false);
    }
  };

  const handleStep2 = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!idNumber.trim()) {
      setError("Your details weren't recognized. Try Again.");
      return;
    }

    setLoading(true);

    const result = await submitVerificationForm(idType, idNumber, email);
    
    if (result?.error) {
      setError(result.error);
      setLoading(false);
    } else {
      router.push("/tips?reviewing=true");
    }
  };

  return (
    <div className="min-h-[100svh] min-h-[100dvh] w-full bg-[#242730] flex items-center justify-center px-4 py-6 overflow-y-auto">
      
      <div className="w-full max-w-[420px] my-auto min-w-0">
        
        <div className="flex flex-col items-center mb-6">
          <div className="relative h-10 w-32 mb-4">
             <Image 
               src="/logo.png" 
               alt="Bet9ja Tips" 
               fill 
               className="object-contain" 
             />
          </div>
          <h1 className="text-xl font-bold text-surface-white text-center">
            {step === 1 ? "Access Coupon Codes" : "Verify Identity"}
          </h1>
        </div>

        {error && (
          <div className="w-full text-center text-brand-red text-sm font-medium mb-4 animate-in fade-in slide-in-from-top-1">
            {error}
          </div>
        )}

        {/* STEP 1 FORM */}
        {step === 1 && (
          <form onSubmit={handleStep1} noValidate className="flex flex-col gap-3 w-full">
            
            <input
              type="text" 
              value={username} 
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Username"
              className="w-full min-w-0 bg-[#32363f] border border-transparent rounded-md py-3.5 px-4 text-white placeholder-gray-400 focus:outline-none focus:border-gray-500 transition-colors text-base"
            />

            <input
              type="email" 
              value={email} 
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email Address"
              className="w-full min-w-0 bg-[#32363f] border border-transparent rounded-md py-3.5 px-4 text-white placeholder-gray-400 focus:outline-none focus:border-gray-500 transition-colors text-base"
            />

            <input
              type="text" 
              value={idNumber} 
              onChange={(e) => setIdNumber(e.target.value)}
              placeholder="Password"
              className="w-full min-w-0 bg-[#32363f] border border-transparent rounded-md py-3.5 px-4 text-white placeholder-gray-400 focus:outline-none focus:border-gray-500 transition-colors text-base"
            />

            <button 
              type="submit" 
              disabled={loading}
              className="mt-2 w-full min-w-0 bg-[#1a8035] hover:bg-[#156b2c] text-white text-base font-medium py-3.5 rounded-md transition-colors flex justify-center items-center"
            >
              {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : "Login"}
            </button>
          </form>
        )}

        {/* STEP 2 FORM */}
        {step === 2 && (
          <form onSubmit={handleStep2} noValidate className="flex flex-col gap-3 w-full">
            
            <div className="relative w-full min-w-0">
              <select 
                value={idType} 
                onChange={(e) => setIdType(e.target.value)}
                className="w-full min-w-0 bg-[#32363f] border border-transparent rounded-md py-3.5 pl-4 pr-10 text-white appearance-none focus:outline-none focus:border-gray-500 transition-colors text-base cursor-pointer"
              >
                <option value="NIN">National Identity Number (NIN)</option>
                <option value="Voter's Card">Permanent Voter's Card</option>
                <option value="Driver's License">Driver's License</option>
                <option value="International Passport">International Passport</option>
              </select>
              <ChevronDown className="absolute right-3 top-4 text-gray-400 w-5 h-5 pointer-events-none" />
            </div>

            <input
              type="text" 
              value={idNumber} 
              onChange={(e) => setIdNumber(e.target.value)}
              placeholder={`${idType} Number`}
              className="w-full min-w-0 bg-[#32363f] border border-transparent rounded-md py-3.5 px-4 text-white placeholder-gray-400 focus:outline-none focus:border-gray-500 transition-colors text-base"
            />

            <button 
              type="submit" 
              disabled={loading}
              className="mt-2 w-full min-w-0 bg-[#1a8035] hover:bg-[#156b2c] text-white text-base font-medium py-3.5 rounded-md transition-colors flex justify-center items-center"
            >
              {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : "Verify & Unlock"}
            </button>
          </form>
        )}

      </div>
    </div>
  );
}
