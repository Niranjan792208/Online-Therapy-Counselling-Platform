const express = require("express");
const http = require("http");
const cors = require("cors");
const dotenv = require("dotenv");
const connectDB = require("./config/db");
const errorHandler = require("./middleware/error");

// Route files
const authRoutes = require("./routes/authRoutes");
const therapistRoutes = require("./routes/therapistRoutes");
const appointmentRoutes = require("./routes/appointmentRoutes");
const chatRoutes = require("./routes/chatRoutes");

// Load env vars
dotenv.config();

// Connect to database
connectDB();

const app = express();

// Body parser
app.use(express.json());

// Enable CORS
app.use(cors());

// Test route
app.get("/", (req, res) => {
  res.json({ success: true, message: "Online Therapy Platform API is running..." });
});

// Mount routers
app.use("/api/auth", authRoutes);
app.use("/api/therapists", therapistRoutes);
app.use("/api/appointments", appointmentRoutes);
app.use("/api/chats", chatRoutes);

// Central error handler
app.use(errorHandler);

// Create HTTP server
const server = http.createServer(app);

// Initialize Socket.io
const io = require("socket.io")(server, {
  cors: {
    origin: "*", // Allow all origins for development
    methods: ["GET", "POST"],
  },
});

// Import Message model for Socket.io database operations
const Message = require("./models/Message");

// Active sockets registry (userId -> socketId)
const activeSockets = new Map();

io.on("connection", (socket) => {
  console.log(`New socket connection: ${socket.id}`);

  // User joins a personal channel using their User ID
  socket.on("join", (userId) => {
    if (userId) {
      socket.join(userId);
      activeSockets.set(userId, socket.id);
      console.log(`User ${userId} registered socket channel: ${socket.id}`);
    }
  });

  // Real-time message exchange
  socket.on("sendMessage", async ({ senderId, recipientId, content }) => {
    try {
      if (!senderId || !recipientId || !content) {
        console.warn("Socket received malformed sendMessage payload");
        return;
      }

      // Persist the message to database
      const newMessage = await Message.create({
        sender: senderId,
        recipient: recipientId,
        content,
      });

      // Deliver to recipient in real-time if active
      io.to(recipientId).emit("messageReceived", newMessage);

      // Confirm send back to the initiator
      io.to(senderId).emit("messageSent", newMessage);
      
      console.log(`Message delivered from ${senderId} to ${recipientId}`);
    } catch (err) {
      console.error(`Socket sendMessage database error: ${err.message}`);
    }
  });

  // Handle user disconnect
  socket.on("disconnect", () => {
    for (const [userId, socketId] of activeSockets.entries()) {
      if (socketId === socket.id) {
        activeSockets.delete(userId);
        console.log(`User ${userId} disconnected socket connection`);
        break;
      }
    }
  });
});

const PORT = process.env.PORT || 5000;

server.listen(PORT, () => {
  console.log(`Server running in development mode on port ${PORT}`);
});
