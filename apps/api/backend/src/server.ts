import 'dotenv/config';
import express, { Request, Response } from 'express';
import cookieSession from 'cookie-session';
import cors from 'cors';
import crypto from './crypto/crypto';

// user classes
import db from './services/databaseService';

// route stuff
const app = express();
const PORT = process.env.PORT || 5000;
import verifyRoute from './routes/verify';
import coursesRoute from './routes/courses';
import courseRoute from './routes/course';
import assignmentsRoute from './routes/assignments';
import assignmentRoute from './routes/assignment';
import submissionsRoute from './routes/submissions';
import selfRoute from './routes/me';
import dashboardRoute from './routes/dashboard';
import courseWorkloadRoute from './routes/courseWorkload';
import historicalImpactRoute from './routes/historicalImpact';
import monteCarloRoute from './routes/monteCarlo';

db.initAllTables();

// Basic health check route
app.get('/healthz', (_req: Request, res: Response) => {
  res.json({ ok: true, status: 'healthy' });
});

const frontendOrigin = 'http://localhost:3001';
const allowedOrigins = process.env.NODE_ENV === 'production'
  ? frontendOrigin
  : [frontendOrigin, 'http://localhost:3001'];

app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
  })
);

app.use(
  cookieSession({
    name: 'AxiomCookie',
    keys: ['examplelol'],
    maxAge: 24 * 60 * 60 * 1000,
    httpOnly: false,
  })
);

// main routes
app.get('/', (req, res) => {
  res.send('Connection Successful!');
});

app.use(express.json());
app.use('/api', verifyRoute);
app.use('/api', courseWorkloadRoute);
app.use('/api', coursesRoute);
app.use('/api', courseRoute);
app.use('/api', assignmentsRoute);
app.use('/api', assignmentRoute);
app.use('/api', submissionsRoute);
app.use('/api', selfRoute);
app.use('/api', dashboardRoute);
app.use('/api', historicalImpactRoute);
app.use('/api', monteCarloRoute);

app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});
export { app, crypto };
export default app;
