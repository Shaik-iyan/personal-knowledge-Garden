const express = require("express");
const cors = require("cors");
require("dotenv").config();

const app = express();

const noteRoutes = require("./routes/noteRoutes");
app.use(cors());
app.use(express.json());


app.use("/api/notes",noteRoutes);



const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});