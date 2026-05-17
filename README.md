# Credit Risk Model

A Nuxt 3 demo app for training and evaluating a credit risk model on the provided UCI credit card dataset.

## What it does

- Loads the provided dataset file `UCI_Credit_Card.csv`.
- Parses CSV data in the browser using `PapaParse`.
- Performs feature engineering and standardization on the dataset.
- Trains one of three models:
  - Random Forest
  - Gradient Boosting
  - Logistic Regression
- Shows dataset statistics, visualizations, and model performance metrics.
- Allows single-customer credit-risk prediction using the trained model.

## How it works

This app is built specifically for the included dataset and expects the same feature names used in `UCI_Credit_Card.csv`.
It depends on the dataset structure, including columns like:

- `LIMIT_BAL`
- `SEX`
- `EDUCATION`
- `MARRIAGE`
- `AGE`
- `PAY_0` through `PAY_6`
- `BILL_AMT1` through `BILL_AMT6`
- `PAY_AMT1` through `PAY_AMT6`
- `default.payment.next.month`

The UI reads the CSV, maps the label column to `DEFAULT`, drops the `ID` column, and converts all numeric values. The model pipeline is implemented in `composables/useML.ts` and includes:

- feature engineering for bill/payment aggregates and ratios
- scaling/standardization
- training and prediction logic for the supported models
- evaluation metrics and threshold-based classification

> The application is designed to work only with the provided dataset. Using a different CSV format or different column names will break the dataset parsing and model pipeline.

## Tech stack

- Nuxt 3
- Vue 3
- Tailwind CSS
- Chart.js
- vue-chartjs
- PapaParse
- Custom browser-side ML code in `composables/useML.ts`

## Screenshots

### Main dashboard

![Dashboard](Screenshots/Dashboard.png)

### Dataset uploaded

![Dataset Uploaded](Screenshots/Dataset_Uploaded.png)

### Training and evaluation

![Train and Evaluate](Screenshots/Train_and_Evaluate.png)

### Model insights

![Model Insights](Screenshots/Model_Insights.png)

### Single customer prediction

![Single Product Analysis](Screenshots/Single_Product_analysis.png)

## Usage

1. Run `npm install`
2. Start the app with `npm run dev`
3. Upload `UCI_Credit_Card.csv`
4. Choose a model and training configuration
5. Train the model and inspect metrics
6. Use the single prediction panel to evaluate one customer record

## Notes

- The dataset is loaded in the browser, so training runs locally in the client.
- The dataset format must match the provided CSV exactly to work.
