const express = require('express');
const router = express.Router();

const {
  forgotPassword,
  registerUser,
  loginUser,
  getProfile,
  resetPassword,
  verifyEmail,
  resendVerification,
  refreshToken,
  logout,
  signInWithGoogle,
  requestPhoneOtp,
  verifyPhoneOtp,
} = require('../controllers/authController');

const authMiddleware = require('../middleware/authMiddleware');
const asyncHandler = require('../middleware/asyncHandler');
const {
  loginAttemptLimiter,
  registrationLimiter,
  requestAuthEmailLimiter,
  resetPasswordLimiter,
  refreshTokenLimiter,
  phoneOtpRequestLimiter,
  phoneOtpVerifyLimiter,
} = require('../middleware/authRateLimit');

// Register
router.post('/register', registrationLimiter, registerUser);

// Login
router.post('/login', loginAttemptLimiter, loginUser);
router.post('/google', loginAttemptLimiter, asyncHandler(signInWithGoogle));
router.post('/otp/request', phoneOtpRequestLimiter, asyncHandler(requestPhoneOtp));
router.post('/otp/resend', phoneOtpRequestLimiter, asyncHandler(requestPhoneOtp));
router.post('/otp/verify', phoneOtpVerifyLimiter, asyncHandler(verifyPhoneOtp));

router.post('/forgot-password', requestAuthEmailLimiter, asyncHandler(forgotPassword));
router.post('/reset-password', resetPasswordLimiter, asyncHandler(resetPassword));
router.post('/verify-email', resetPasswordLimiter, asyncHandler(verifyEmail));
router.post('/resend-verification', requestAuthEmailLimiter, asyncHandler(resendVerification));
router.post('/refresh', refreshTokenLimiter, asyncHandler(refreshToken));
router.post('/logout', asyncHandler(logout));

// Get logged-in user profile
router.get('/profile', authMiddleware, getProfile);

module.exports = router;