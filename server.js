const express = require('express');
const app = express();

// Security middleware
app.use((req, res, next) => {
  // Basic security headers
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  
  // CORS headers for API access
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  
  next();
});

// Simple rate limiting (max 100 requests per minute per IP)
const rateLimit = require('express-rate-limit');
const limiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 100, // limit each IP to 100 requests per windowMs
  message: {
    error: 'Too many requests',
    message: 'Rate limit exceeded. Please try again later.'
  }
});
app.use(limiter);

// Request logging middleware
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - start;
    console.log(`${req.method} ${req.originalUrl} ${res.statusCode} ${duration}ms`);
  });
  next();
});

const port = process.env.PORT || 3000;

// Helper function to validate and return status code response
function handleStatusCodeRequest(req, res, statusCode, ignoredPath = null) {
  // Validate that the status code is a valid HTTP status code
  if (isNaN(statusCode) || statusCode < 100 || statusCode > 599) {
    return res.status(400).json({
      error: 'Invalid status code',
      message: 'Status code must be between 100 and 599',
      received: req.params.statusCode
    });
  }
  
  // Return the requested status code with a descriptive message
  const response = {
    statusCode: statusCode,
    method: req.method,
    message: `Returning status code ${statusCode} for ${req.method} request`,
    timestamp: new Date().toISOString()
  };
  
  if (ignoredPath) {
    response.ignoredPath = ignoredPath;
  }

  if (statusCode == 499) {
    const delayMs = 100000; // 100 seconds
    const timer = setTimeout(() => {
      console.log("Returning 499 after delay");
      if (!res.headersSent) {
        res.status(statusCode).json(response);
      }
    }, delayMs);

    // Clear the timer if the client disconnects before the delay completes
    req.on('close', () => {
      if (!res.headersSent) {
        clearTimeout(timer);
      }
    });

    return; // don't send the immediate response below
  }
  
  res.status(statusCode).json(response);
}

// Flexible route that returns the status code from the URL for ALL HTTP methods
// Ignores any additional path after the status code
app.all('/:statusCode/*', (req, res) => {
  const statusCode = parseInt(req.params.statusCode);
  handleStatusCodeRequest(req, res, statusCode, req.params[0]);
});

// Also handle exact status code matches (without additional path)
app.all('/:statusCode', (req, res) => {
  const statusCode = parseInt(req.params.statusCode);
  handleStatusCodeRequest(req, res, statusCode);
});

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({
    status: 'OK',
    timestamp: new Date().toISOString(),
    uptime: process.uptime()
  });
});

// Default route for root path
app.get('/', (req, res) => {
  res.json({
    message: 'Flexible status code server',
    usage: 'Any HTTP method to /{statusCode} or /{statusCode}/anything returns that status code',
    examples: [
      'GET /503 returns status code 503',
      'POST /404/ignored/path returns status code 404',
      'PUT /201/somevalue returns status code 201',
      'DELETE /204/anything/here returns status code 204'
    ],
    endpoints: {
      '/': 'This help message',
      '/health': 'Health check endpoint',
      '/{statusCode}': 'Return specified status code',
      '/{statusCode}/*': 'Return specified status code (ignores path)'
    }
  });
});

// Global error handler
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  res.status(500).json({
    error: 'Internal server error',
    message: 'An unexpected error occurred',
    timestamp: new Date().toISOString()
  });
});

// 404 handler for unmatched routes
app.use((req, res) => {
  res.status(404).json({
    error: 'Not found',
    message: 'The requested endpoint does not exist',
    timestamp: new Date().toISOString()
  });
});

app.listen(port, () => {
  console.log(`Server listening on port ${port}`);
  console.log(`Health check available at http://localhost:${port}/health`);
});

